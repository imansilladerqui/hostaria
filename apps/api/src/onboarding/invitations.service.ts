import {
  INVITATION_TTL_DAYS,
  type Invitation,
  type JobTitle,
  type JoinInput,
  PASSWORD_MIN_LENGTH,
  type Role,
  type SignupInput,
} from "@hostaria/shared";
import {
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { and, eq, gt, isNull, type SQL, sql } from "drizzle-orm";
import { LoginThrottle } from "../auth/loginThrottle.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { generateSessionToken, hashSessionToken } from "../auth/sessionToken.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { hotelInvitations, hotels, memberships, users } from "../db/schema.js";

const DAY_MS = 24 * 60 * 60 * 1000;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
/** La conexión o una transacción abierta: quien crea un enlace y manda el correo, lo hace en una. */
export type Executor = Database | Tx;

/** Para reenviar o anular: un enlace de hotel (consola) o del equipo de un hotel concreto. */
export type InvitationScope = { kind: "hotel" } | { kind: "team"; hotelId: string };

const expiry = (ttlDays: number) => new Date(Date.now() + ttlDays * DAY_MS);

const pending = () =>
  and(isNull(hotelInvitations.usedAt), gt(hotelInvitations.expiresAt, sql`now()`));

/**
 * Los enlaces de alta. Todo con la conexión propietaria: quien abre un
 * enlace aún no tiene sesión, y los de hotel no son de ningún hotel. Por eso el servicio solo
 * hace cosas acotadas: crear, reenviar o anular un enlace, enseñar a quién va y canjearlo una vez.
 */
@Injectable()
export class InvitationsService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly throttle: LoginThrottle,
  ) {}

  /** Un enlace para un hotel nuevo. Lo crean el comando `pnpm invite` y la consola. */
  async createHotel(
    input: {
      email: string;
      jobTitle: JobTitle;
      hotelName?: string;
      note?: string;
      invitedBy?: string;
    },
    ttlDays = INVITATION_TTL_DAYS,
    db: Executor = this.root,
  ) {
    const email = input.email.trim().toLowerCase();
    const [open] = await db
      .select({ id: hotelInvitations.id })
      .from(hotelInvitations)
      .where(and(eq(hotelInvitations.kind, "hotel"), eq(hotelInvitations.email, email), pending()))
      .limit(1);
    if (open) throw this.alreadyPending();
    return this.insert(db, ttlDays, {
      kind: "hotel",
      email,
      jobTitle: input.jobTitle,
      role: "owner",
      hotelName: input.hotelName?.trim() || null,
      note: input.note?.trim() || null,
      invitedBy: input.invitedBy ?? null,
    });
  }

  /** Un enlace para sumar a alguien al equipo de un hotel. Lo crea su dirección. */
  async createTeam(
    input: { hotelId: string; email: string; role: Role; invitedBy: string },
    ttlDays = INVITATION_TTL_DAYS,
    db: Executor = this.root,
  ) {
    const email = input.email.trim().toLowerCase();
    const [member] = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.hotelId, input.hotelId), eq(users.email, email)))
      .limit(1);
    if (member) {
      throw new ConflictException(apiError("alreadyMember", "Esta persona ya está en el equipo"));
    }
    const [open] = await db
      .select({ id: hotelInvitations.id })
      .from(hotelInvitations)
      .where(
        and(
          eq(hotelInvitations.hotelId, input.hotelId),
          eq(hotelInvitations.email, email),
          pending(),
        ),
      )
      .limit(1);
    if (open) throw this.alreadyPending();
    return this.insert(db, ttlDays, {
      kind: "team",
      email,
      role: input.role,
      hotelId: input.hotelId,
      invitedBy: input.invitedBy,
    });
  }

  /**
   * Reenviar = enlace NUEVO. El token viejo deja de valer (cambia su hash) y el plazo vuelve a
   * empezar. No hay otra forma: el token no está guardado en ningún sitio para volver a mandarlo.
   */
  async rotate(id: string, scope: InvitationScope, ttlDays: number, db: Executor = this.root) {
    const token = generateSessionToken();
    const expiresAt = expiry(ttlDays);
    const [row] = await db
      .update(hotelInvitations)
      .set({ tokenHash: hashSessionToken(token), expiresAt })
      .where(and(eq(hotelInvitations.id, id), isNull(hotelInvitations.usedAt), this.scoped(scope)))
      .returning();
    if (!row) throw this.notFound();
    return { ...row, token };
  }

  /** Anular un enlace sin usar. Se borra: un enlace anulado no necesita historia. */
  async revoke(id: string, scope: InvitationScope) {
    const [row] = await this.root
      .delete(hotelInvitations)
      .where(and(eq(hotelInvitations.id, id), isNull(hotelInvitations.usedAt), this.scoped(scope)))
      .returning({ id: hotelInvitations.id });
    if (!row) throw this.notFound();
  }

  /** Lo que ve quien abre el enlace. Si ya no vale, dice por qué. */
  async peek(token: string): Promise<Invitation> {
    const invitation = await this.find(token);
    const [account] = await this.root
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, invitation.email))
      .limit(1);
    let hotelName = invitation.hotelName;
    if (invitation.kind === "team" && invitation.hotelId) {
      const [hotel] = await this.root
        .select({ name: hotels.name, suspendedAt: hotels.suspendedAt })
        .from(hotels)
        .where(eq(hotels.id, invitation.hotelId))
        .limit(1);
      if (hotel?.suspendedAt) throw this.suspended();
      hotelName = hotel?.name ?? null;
    }
    return {
      kind: invitation.kind,
      email: invitation.email,
      jobTitle: invitation.jobTitle,
      role: invitation.role,
      hotelName,
      expiresAt: invitation.expiresAt.toISOString(),
      existingAccount: Boolean(account),
    };
  }

  /**
   * Canjea un enlace de hotel: cuenta (o la que ya tenía), hotel y su acceso como dirección,
   * todo en una transacción. Si algo falla, el enlace sigue sin usar y se puede reintentar.
   */
  async accept(input: SignupInput, ip: string): Promise<{ userId: string; hotelId: string }> {
    return this.root.transaction(async (tx) => {
      const invitation = await this.claim(tx, input.token, "hotel");
      const userId = await this.account(tx, invitation.email, input, ip);
      const [hotel] = await tx
        .insert(hotels)
        .values({ ...input.hotel })
        .returning({ id: hotels.id });
      if (!hotel) throw new Error("No se pudo crear el hotel");
      await tx
        .insert(memberships)
        .values({ userId, hotelId: hotel.id, role: "owner", jobTitle: invitation.jobTitle });
      await tx
        .update(hotelInvitations)
        .set({ hotelId: hotel.id })
        .where(eq(hotelInvitations.id, invitation.id));
      return { userId, hotelId: hotel.id };
    });
  }

  /** Canjea un enlace de equipo: la cuenta y su acceso al hotel, con el rol que eligió la dirección. */
  async join(input: JoinInput, ip: string): Promise<{ userId: string; hotelId: string }> {
    return this.root.transaction(async (tx) => {
      const invitation = await this.claim(tx, input.token, "team");
      if (!invitation.hotelId) throw this.notFound();
      // A un hotel de baja no se une nadie. Al lanzar, la transacción deshace el canje.
      const [hotel] = await tx
        .select({ suspendedAt: hotels.suspendedAt })
        .from(hotels)
        .where(eq(hotels.id, invitation.hotelId));
      if (hotel?.suspendedAt) throw this.suspended();
      const userId = await this.account(tx, invitation.email, input, ip);
      const [added] = await tx
        .insert(memberships)
        .values({ userId, hotelId: invitation.hotelId, role: invitation.role })
        .onConflictDoNothing()
        .returning({ userId: memberships.userId });
      if (!added) {
        throw new ConflictException(
          apiError("alreadyMember", "Ya estás en el equipo de este hotel"),
        );
      }
      return { userId, hotelId: invitation.hotelId };
    });
  }

  /**
   * Marcar como usado ES la comprobación: si dos pestañas lo canjean a la vez, Postgres
   * bloquea la fila y la segunda ya no encuentra un enlace «sin usar». Sin carreras.
   */
  private suspended() {
    return new GoneException(apiError("hotelSuspended", "Este hotel está dado de baja"));
  }

  private async claim(tx: Tx, token: string, kind: "hotel" | "team") {
    const [invitation] = await tx
      .update(hotelInvitations)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(hotelInvitations.tokenHash, hashSessionToken(token)),
          eq(hotelInvitations.kind, kind),
          pending(),
        ),
      )
      .returning();
    if (!invitation) {
      const found = await this.find(token); // Lanza el motivo: no existe, caducado o usado.
      if (found.kind !== kind) throw this.notFound();
      throw new GoneException(apiError("invitationUsed", "Este enlace ya se ha usado"));
    }
    return invitation;
  }

  private async insert(
    db: Executor,
    ttlDays: number,
    values: Omit<typeof hotelInvitations.$inferInsert, "tokenHash" | "expiresAt">,
  ) {
    const token = generateSessionToken();
    const expiresAt = expiry(ttlDays);
    const [row] = await db
      .insert(hotelInvitations)
      .values({ ...values, tokenHash: hashSessionToken(token), expiresAt })
      .returning({ id: hotelInvitations.id });
    if (!row) throw new Error("No se pudo crear el enlace");
    return { id: row.id, token, expiresAt };
  }

  private scoped(scope: InvitationScope): SQL | undefined {
    return scope.kind === "hotel"
      ? eq(hotelInvitations.kind, "hotel")
      : and(eq(hotelInvitations.kind, "team"), eq(hotelInvitations.hotelId, scope.hotelId));
  }

  /** La cuenta del alta: si ya existe, confirma su contraseña; si no, la crea. */
  private async account(tx: Tx, email: string, input: JoinInput, ip: string) {
    const [existing] = await tx
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing) {
      // El mismo freno que el login: el enlace no sirve para probar contraseñas sin límite.
      this.throttle.assertAllowed(email, ip);
      if (!(await verifyPassword(existing.passwordHash, input.password))) {
        this.throttle.recordFailure(email, ip);
        throw new UnauthorizedException(apiError("badCredentials", "Contraseña incorrecta"));
      }
      this.throttle.recordSuccess(email);
      return existing.id;
    }
    if (!input.name) {
      throw new UnprocessableEntityException(apiError("nameMissing", "Falta tu nombre"));
    }
    if (input.password.length < PASSWORD_MIN_LENGTH) {
      throw new UnprocessableEntityException(
        apiError(
          "passwordTooShort",
          `La contraseña necesita al menos ${PASSWORD_MIN_LENGTH} caracteres`,
          { min: PASSWORD_MIN_LENGTH },
        ),
      );
    }
    const [created] = await tx
      .insert(users)
      .values({
        email,
        name: input.name,
        // Hasta que lo edite en «Mi cuenta»: la primera palabra es el nombre.
        firstName: input.name.split(" ")[0] ?? input.name,
        lastName: input.name.split(" ").slice(1).join(" "),
        passwordHash: await hashPassword(input.password),
      })
      .returning({ id: users.id });
    if (!created) throw new Error("No se pudo crear la cuenta");
    return created.id;
  }

  private async find(token: string) {
    const [invitation] = await this.root
      .select()
      .from(hotelInvitations)
      .where(eq(hotelInvitations.tokenHash, hashSessionToken(token)))
      .limit(1);
    if (!invitation) {
      throw new NotFoundException(apiError("invitationInvalid", "Este enlace de alta no existe"));
    }
    if (invitation.usedAt) {
      throw new GoneException(apiError("invitationUsed", "Este enlace ya se ha usado"));
    }
    if (invitation.expiresAt <= new Date()) {
      throw new GoneException(apiError("invitationExpired", "Este enlace ha caducado"));
    }
    return invitation;
  }

  private notFound() {
    return new NotFoundException(apiError("invitationInvalid", "Este enlace de alta no existe"));
  }

  private alreadyPending() {
    return new ConflictException(
      apiError("invitationPending", "Ya hay un enlace sin usar para este email: reenvíalo"),
    );
  }
}
