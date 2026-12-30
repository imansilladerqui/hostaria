import type { LoginInput, UserLocale } from "@hostaria/shared";
import { ForbiddenException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { and, asc, desc, eq, gt, isNull, lte } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB, DB_ROOT } from "../db/client.js";
import {
  hotelOnboarded,
  hotels,
  isPlatformAdmin,
  memberships,
  platformAdmins,
  sessions,
  supportAccesses,
  users,
} from "../db/schema.js";
import { LoginThrottle } from "./loginThrottle.js";
import { getDummyHash, verifyPassword } from "./password.js";
import type { AnySession } from "./sessionContext.js";
import { generateSessionToken, hashSessionToken, SESSION_TTL_MS } from "./sessionToken.js";

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly throttle: LoginThrottle,
  ) {}

  /** Comprueba email y contraseña y abre una sesión. Devuelve el token para la cookie. */
  async login(
    { email, password }: LoginInput,
    ip: string,
  ): Promise<{ token: string; expiresAt: Date; locale: UserLocale | null }> {
    this.throttle.assertAllowed(email, ip);
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);

    // Verificamos siempre, exista o no el usuario, para que el tiempo de respuesta sea igual.
    const valid = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);
    if (!user || !valid) {
      this.throttle.recordFailure(email, ip);
      // Mismo mensaje para email inexistente y contraseña mala: no damos pistas.
      throw new UnauthorizedException(apiError("badCredentials", "Email o contraseña incorrectos"));
    }

    // Con varios hoteles, entra en el último que usó (si aún tiene rol en él); si no, en el primero.
    // Los hoteles dados de baja no cuentan: nadie entra en ellos.
    const [lastUsed] = await this.db
      .select({ hotelId: memberships.hotelId })
      .from(sessions)
      .innerJoin(
        memberships,
        and(eq(memberships.userId, sessions.userId), eq(memberships.hotelId, sessions.hotelId)),
      )
      .innerJoin(hotels, eq(hotels.id, memberships.hotelId))
      .where(and(eq(sessions.userId, user.id), isNull(hotels.suspendedAt)))
      .orderBy(desc(sessions.createdAt))
      .limit(1);
    const [first] = await this.db
      .select({ hotelId: memberships.hotelId })
      .from(memberships)
      .innerJoin(hotels, eq(hotels.id, memberships.hotelId))
      .where(and(eq(memberships.userId, user.id), isNull(hotels.suspendedAt)))
      .orderBy(asc(memberships.createdAt), asc(memberships.hotelId))
      .limit(1);
    this.throttle.recordSuccess(email);
    const membership = lastUsed ?? first;
    // Sin hotel solo entra el equipo de la plataforma: su sesión abre la consola y nada más.
    const [admin] = membership
      ? []
      : await this.db
          .select({ userId: platformAdmins.userId })
          .from(platformAdmins)
          .where(eq(platformAdmins.userId, user.id))
          .limit(1);
    if (!membership && !admin) {
      // Si tenía hoteles y todos están de baja, se lo decimos: no es un error de contraseña.
      const [suspended] = await this.db
        .select({ hotelId: memberships.hotelId })
        .from(memberships)
        .where(eq(memberships.userId, user.id))
        .limit(1);
      throw suspended
        ? new ForbiddenException(apiError("hotelSuspended", "Este hotel está dado de baja"))
        : new UnauthorizedException(
            apiError("noHotel", "Este usuario no tiene acceso a ningún hotel"),
          );
    }

    // Limpieza de paso: las sesiones caducadas de este usuario ya no sirven. Usa el índice
    // por user_id, así la tabla no crece para siempre sin necesidad de un cron.
    await this.db
      .delete(sessions)
      .where(and(eq(sessions.userId, user.id), lte(sessions.expiresAt, new Date())));

    return {
      ...(await this.openSession(user.id, membership?.hotelId ?? null)),
      locale: user.locale,
    };
  }

  /**
   * Abre una sesión nueva: el login, y el alta de un hotel (que entra sin volver a escribir
   * la contraseña). El token solo existe en la respuesta; en la base, su hash.
   */
  async openSession(userId: string, hotelId: string | null) {
    const token = generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db
      .insert(sessions)
      .values({ tokenHash: hashSessionToken(token), userId, hotelId, expiresAt });
    return { token, expiresAt };
  }

  /** Guarda el idioma del usuario. Es suyo: vale en todos sus hoteles y navegadores. */
  async updateLocale(userId: string, locale: UserLocale) {
    await this.db.update(users).set({ locale }).where(eq(users.id, userId));
  }

  /** Nombre y apellidos; el nombre que se enseña se recalcula con los dos. */
  async updateName(userId: string, firstName: string, lastName: string) {
    const name = `${firstName} ${lastName}`;
    await this.db.update(users).set({ firstName, lastName, name }).where(eq(users.id, userId));
    return name;
  }

  /** Traduce el token de la cookie en una sesión válida, o null si no existe o caducó. */
  async validate(token: string): Promise<AnySession | null> {
    const [row] = await this.db
      .select({
        sessionId: sessions.id,
        supportHotelId: sessions.supportHotelId,
        user: {
          id: users.id,
          email: users.email,
          name: users.name,
          firstName: users.firstName,
          lastName: users.lastName,
          locale: users.locale,
        },
        hotel: {
          id: hotels.id,
          name: hotels.name,
          onboarded: hotelOnboarded,
          suspendedAt: hotels.suspendedAt,
        },
        role: memberships.role,
        platformAdmin: isPlatformAdmin(users.id),
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .leftJoin(hotels, eq(hotels.id, sessions.hotelId))
      .leftJoin(
        memberships,
        and(eq(memberships.userId, sessions.userId), eq(memberships.hotelId, sessions.hotelId)),
      )
      .where(
        and(eq(sessions.tokenHash, hashSessionToken(token)), gt(sessions.expiresAt, new Date())),
      )
      .limit(1);
    if (!row) return null;
    const { hotel, role, supportHotelId, ...base } = row;
    const rest = { ...base, support: false };
    // Modo soporte: solo mientras siga siendo del equipo. Trabaja en ese hotel como dirección.
    if (supportHotelId && rest.platformAdmin) {
      const [target] = await this.db
        .select({
          id: hotels.id,
          name: hotels.name,
          onboarded: hotelOnboarded,
        })
        .from(hotels)
        .where(eq(hotels.id, supportHotelId))
        .limit(1);
      if (target) return { ...rest, hotel: target, role: "owner", support: true };
    }
    // Con hotel: hace falta seguir teniendo rol en él. Si a alguien le quitan el acceso, su
    // sesión deja de valer en la siguiente petición. (`hotel.id`, no `hotel`: con un LEFT JOIN
    // los campos calculados pueden venir aunque no haya hotel.)
    if (hotel?.id) {
      // Un hotel de baja tampoco: la sesión deja de valer aunque alguien la conserve.
      if (!role || hotel.suspendedAt) return null;
      const { suspendedAt: _, ...open } = hotel;
      return { ...rest, hotel: { ...open, id: hotel.id, name: hotel.name ?? "" }, role };
    }
    // Sin hotel: solo vale si sigue siendo del equipo de la plataforma.
    return rest.platformAdmin ? { ...rest, hotel: null, role: null } : null;
  }

  async logout(token: string): Promise<void> {
    const [closed] = await this.db
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashSessionToken(token)))
      .returning({ userId: sessions.userId, supportHotelId: sessions.supportHotelId });
    // Si cierra sesión dentro de un hotel en modo soporte, ese acceso termina aquí.
    // Con la conexión propietaria: la app no puede tocar los accesos de soporte.
    if (closed?.supportHotelId) {
      await this.root
        .update(supportAccesses)
        .set({ endedAt: new Date() })
        .where(
          and(
            eq(supportAccesses.hotelId, closed.supportHotelId),
            eq(supportAccesses.userId, closed.userId),
            isNull(supportAccesses.endedAt),
          ),
        );
    }
  }
}
