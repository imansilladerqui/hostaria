import { addDays, formatReservationCode, type IsoDate } from "@hostaria/shared";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client.js";

/**
 * Lo que ve la IA al revisar el hotel: su estado de ahora, en texto corto. Va con la base del
 * hotel (RLS), así que solo ve lo suyo. Lleva códigos de reserva y números de habitación, que
 * es lo que la IA usa para proponer, y ningún dato personal.
 */

const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
const code = (value: number) => formatReservationCode(value);

const rows = async <T extends Record<string, unknown>>(
  db: Database,
  query: ReturnType<typeof sql>,
) => (await db.execute<T>(query)).rows;

/** La huella de los datos: si no cambia, la revisión anterior sigue valiendo. */
export const hotelFingerprint = async (db: Database, today: IsoDate) => {
  const [row] = await rows<{ fingerprint: string }>(
    db,
    sql`select md5(concat_ws('|', ${today}::text,
      (select count(*) || '·' || coalesce(max(updated_at)::text, '') from reservations),
      (select count(*) || '·' || coalesce(max(updated_at)::text, '') from daily_rates),
      (select count(*) || '·' || coalesce(max(updated_at)::text, '') from guests),
      (select count(*) filter (where active) || '/' || count(*) from rooms)
    )) as fingerprint`,
  );
  return row?.fingerprint ?? "";
};

export const hotelSnapshot = async (db: Database, today: IsoDate): Promise<string> => {
  const lines: string[] = [];
  const section = (title: string, items: string[], empty = "nada") =>
    lines.push(
      `\n## ${title}`,
      ...(items.length ? items.map((item) => `- ${item}`) : [`- ${empty}`]),
    );

  const [total] = await rows<{ rooms: number; inactive: string | null }>(
    db,
    sql`select count(*) filter (where active)::int as rooms,
      string_agg(number, ', ' order by number) filter (where not active) as inactive from rooms`,
  );
  lines.push(
    `Habitaciones en servicio: ${total?.rooms ?? 0}. Fuera de servicio: ${total?.inactive ?? "ninguna"}.`,
  );

  const nights = await rows<{ night: string; sold: number }>(
    db,
    sql`select n::date::text as night, count(r.id)::int as sold
      from generate_series(${today}::date, ${addDays(today, 13)}::date, '1 day') n
      left join reservations r on r.status in ('confirmed', 'checked_in')
        and r.check_in <= n and r.check_out > n
      group by n order by n`,
  );
  section("Ocupación de las próximas 14 noches (vendidas de las que hay)", [
    nights.map((night) => `${night.night.slice(5)}: ${night.sold}`).join(" · "),
  ]);

  const prices = await rows<{
    type: string;
    plan: string;
    missing: number;
    low: number | null;
    high: number | null;
    min_stay: number | null;
  }>(
    db,
    sql`select t.code as type, p.code as plan,
        (30 - count(d.date) filter (where d.date < ${addDays(today, 30)}::date))::int as missing,
        min(d.amount_cents) filter (where d.date < ${addDays(today, 14)}::date)::int as low,
        max(d.amount_cents) filter (where d.date < ${addDays(today, 14)}::date)::int as high,
        max(d.min_stay) filter (where d.date < ${addDays(today, 14)}::date)::int as min_stay
      from room_types t cross join rate_plans p
      left join daily_rates d on d.room_type_id = t.id and d.rate_plan_id = p.id
        and d.date >= ${today}::date and d.date < ${addDays(today, 30)}::date
      where t.active and p.active
      group by t.code, p.code, t.sort_order order by t.sort_order, p.code`,
  );
  section(
    "Precios (próximos 14 días) y noches sin precio (próximos 30)",
    prices.map(
      (price) =>
        `${price.type} · ${price.plan}: ${price.low === null ? "sin precio" : `${euros(price.low)} a ${euros(price.high ?? price.low)}`}, estancia mínima ${price.min_stay ?? 1}; noches sin precio: ${price.missing}`,
    ),
  );

  const arrivals = await rows<{
    code: number;
    check_in: string;
    nights: number;
    type: string;
    room: string | null;
    people: number;
    travellers: number;
    total: number;
  }>(
    db,
    sql`select r.code, r.check_in::text, (r.check_out - r.check_in)::int as nights,
        t.code as type, rm.number as room, (r.adults + r.children)::int as people,
        (select count(*) from reservation_guests g where g.reservation_id = r.id)::int as travellers,
        r.total_cents::int as total
      from reservations r
      join room_types t on t.id = r.room_type_id
      left join rooms rm on rm.id = r.room_id
      where r.status = 'confirmed' and r.check_in between ${today}::date and ${addDays(today, 3)}::date
      order by r.check_in, r.code`,
  );
  section(
    "Llegadas de hoy a 3 días",
    arrivals.map(
      (stay) =>
        `${code(stay.code)}, llega ${stay.check_in} (${stay.nights} noches), ${stay.type}, habitación ${stay.room ?? "SIN ASIGNAR"}, ${stay.people} personas (${stay.travellers} con ficha), total ${euros(stay.total)}`,
    ),
  );

  const unassigned = await rows<{ code: number; check_in: string; type: string }>(
    db,
    sql`select r.code, r.check_in::text, t.code as type from reservations r
      join room_types t on t.id = r.room_type_id
      where r.status = 'confirmed' and r.room_id is null
        and r.check_in between ${addDays(today, 4)}::date and ${addDays(today, 14)}::date
      order by r.check_in limit 30`,
  );
  section(
    "Más reservas sin habitación (de 4 a 14 días)",
    unassigned.map((stay) => `${code(stay.code)} ${stay.type}, llega ${stay.check_in}`),
  );

  const inHouse = await rows<{ code: number; people: number; travellers: number }>(
    db,
    sql`select r.code, (r.adults + r.children)::int as people,
        (select count(*) from reservation_guests g where g.reservation_id = r.id)::int as travellers
      from reservations r where r.status = 'checked_in'
        and (select count(*) from reservation_guests g where g.reservation_id = r.id) < r.adults + r.children`,
  );
  section(
    "Alojados con viajeros sin ficha",
    inHouse.map((stay) => `${code(stay.code)}: ${stay.travellers} de ${stay.people}`),
  );

  return lines.join("\n");
};
