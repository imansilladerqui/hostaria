import { type Me, type MyHotel, type NewHotelInput, todayIn } from "@hostaria/shared";
import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { SessionContext } from "../auth/sessionContext.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { withHotel } from "../db/hotelScope.js";
import { hotelOnboarded, hotels, memberships, sessions } from "../db/schema.js";
import { PlatformSettingsService } from "../platform/platformSettings.service.js";

/** Los próximos días que cuentan en el resumen de cada hotel. */
const AHEAD_DAYS = 30;
const ARRIVALS_WINDOW_DAYS = 7;

/**
 * «Mis hoteles»: los hoteles donde el usuario tiene un rol y cambiar entre ellos.
 *
 * Es la única excepción a «un hotel por petición», y está acotada: la lista sale siempre de
 * `memberships` del usuario de la sesión. Nunca se lee un hotel que el cliente nombre sin
 * comprobar antes que tiene un rol en él.
 */
/** Resúmenes de hoteles a la vez como máximo. */
const PARALLEL_SUMMARIES = 3;

/** Como Promise.all, pero de `size` en `size`, sin cambiar el orden. */
const mapInBatches = async <T, R>(items: T[], size: number, fn: (item: T) => Promise<R>) => {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(...(await Promise.all(items.slice(start, start + size).map(fn))));
  }
  return results;
};

@Injectable()
export class MyHotelsService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly settings: PlatformSettingsService,
  ) {}

  /**
   * Otro hotel con la misma cuenta. Nace como en el alta por invitación (datos fiscales, tú en
   * dirección con tu mismo cargo). Después, la sesión pasa al hotel nuevo para seguir con su Bienvenida (habitaciones, precios y reservas).
   */
  async create(session: SessionContext, input: NewHotelInput): Promise<Me> {
    // Con la conexión raíz: el hotel nuevo aún no existe para el RLS de la sesión.
    const hotelId = await this.root.transaction(async (tx) => {
      const [current] = await tx
        .select({ jobTitle: memberships.jobTitle })
        .from(memberships)
        .where(
          and(eq(memberships.userId, session.user.id), eq(memberships.hotelId, session.hotel.id)),
        );
      const [hotel] = await tx.insert(hotels).values(input).returning({ id: hotels.id });
      if (!hotel) throw new Error("No se pudo crear el hotel");
      await tx.insert(memberships).values({
        userId: session.user.id,
        hotelId: hotel.id,
        role: "owner",
        jobTitle: current?.jobTitle ?? "owner",
      });
      return hotel.id;
    });
    return this.switch(session, hotelId);
  }

  async list(session: SessionContext): Promise<MyHotel[]> {
    // Con la conexión raíz: RLS solo deja ver el hotel de la sesión, y aquí van todos los del
    // usuario. El filtro por `session.user.id` es lo que limita la consulta a lo suyo.
    const rows = await this.root
      .select({
        id: hotels.id,
        name: hotels.name,
        timezone: hotels.timezone,
        currency: hotels.currency,
        role: memberships.role,
      })
      .from(memberships)
      .innerJoin(hotels, eq(hotels.id, memberships.hotelId))
      // Los hoteles de baja no salen: no se puede entrar en ellos.
      .where(and(eq(memberships.userId, session.user.id), isNull(hotels.suspendedAt)))
      .orderBy(asc(hotels.name));

    // Una consulta por hotel se lee mejor que una gigante. Cada una ocupa una conexión, así que
    // van de PARALLEL_SUMMARIES en PARALLEL_SUMMARIES: una cadena con 30 hoteles no deja sin
    // conexiones al resto de peticiones (el pool tiene 10 y esta petición ya usa una).
    return mapInBatches(rows, PARALLEL_SUMMARIES, async ({ timezone, ...hotel }) => {
      const today = todayIn(timezone);
      return {
        ...hotel,
        current: hotel.id === session.hotel.id,
        today,
        // Cada resumen en su propia transacción «como ese hotel»: RLS sigue mandando, y
        // como son conexiones distintas pueden ir en paralelo.
        ...(await withHotel(this.root, hotel.id, (tx) => this.summary(tx, hotel.id, today))),
      };
    });
  }

  /** Cambia el hotel de la sesión. Sin rol en ese hotel: 403, y la sesión no cambia. */
  async switch(session: SessionContext, hotelId: string): Promise<Me> {
    // Con la conexión raíz: dentro de la petición, el RLS es del hotel de ANTES y no dejaría
    // ver el nuevo.
    const [target] = await this.root
      .select({
        id: hotels.id,
        name: hotels.name,
        onboarded: hotelOnboarded,
        role: memberships.role,
      })
      .from(memberships)
      .innerJoin(hotels, eq(hotels.id, memberships.hotelId))
      .where(
        and(
          eq(memberships.userId, session.user.id),
          eq(memberships.hotelId, hotelId),
          isNull(hotels.suspendedAt),
        ),
      )
      .limit(1);
    if (!target)
      throw new ForbiddenException(apiError("hotelForbidden", "No tienes acceso a ese hotel"));

    // También raíz: la sesión pasa a otro hotel, y RLS (con el hotel de antes) lo impediría.
    await this.root.update(sessions).set({ hotelId }).where(eq(sessions.id, session.sessionId));
    return {
      user: session.user,
      support: false,
      hotel: {
        id: target.id,
        name: target.name,
        onboarded: target.onboarded,
      },
      role: target.role,
      platformAdmin: session.platformAdmin,
      announcement: (await this.settings.get()).announcement || null,
    };
  }

  private async summary(tx: Database, hotelId: string, today: string) {
    const last = sql`${today}::date + ${AHEAD_DAYS - 1}::int`;
    const live = sql`r.hotel_id = ${hotelId} and r.status <> 'cancelled'`;
    const result = await tx.execute<{
      rooms: number;
      occupied: number;
      arrivals: number;
      departures: number;
      revenue: number;
      without_room: number;
      missing: number;
    }>(sql`
      select
        (select count(*) from rooms where hotel_id = ${hotelId} and active)::int as rooms,
        (select count(*) from reservations r
          where ${live} and r.check_in <= ${today}::date and r.check_out > ${today}::date)::int as occupied,
        (select count(*) from reservations r where ${live} and r.check_in = ${today}::date)::int as arrivals,
        (select count(*) from reservations r where ${live} and r.check_out = ${today}::date)::int as departures,
        (select coalesce(sum(n.amount_cents), 0) from reservation_nights n
          join reservations r on r.id = n.reservation_id
          where ${live} and n.date between ${today}::date and ${last})::int as revenue,
        (select count(*) from reservations r
          where r.hotel_id = ${hotelId} and r.status = 'confirmed' and r.room_id is null
            and r.check_in between ${today}::date and ${today}::date + ${ARRIVALS_WINDOW_DAYS - 1}::int)::int as without_room,
        (select count(*) from rate_plans p
          join room_types t on t.hotel_id = p.hotel_id and t.active
          cross join generate_series(${today}::date, ${last}, interval '1 day') as night
          where p.hotel_id = ${hotelId} and p.active
            and not exists (
              select 1 from daily_rates d
              where d.rate_plan_id = p.id and d.room_type_id = t.id and d.date = night::date
            ))::int as missing`);
    const row = result.rows[0];
    return {
      rooms: row?.rooms ?? 0,
      occupiedTonight: row?.occupied ?? 0,
      arrivals: row?.arrivals ?? 0,
      departures: row?.departures ?? 0,
      revenueCents: row?.revenue ?? 0,
      withoutRoom: row?.without_room ?? 0,
      missingPrices: row?.missing ?? 0,
    };
  }
}
