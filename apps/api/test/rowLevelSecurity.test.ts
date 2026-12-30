import { sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { APP_ROLE, withHotel } from "../src/db/hotelScope.js";
import { hotels, reservations, rooms } from "../src/db/schema.js";
import { createTestDatabase, resetDatabase } from "./testApp.js";

/**
 * La segunda barrera: aunque una consulta se olvide del `where hotel_id = …`, Postgres no
 * devuelve ni acepta filas de otro hotel. Estas consultas NO filtran a propósito.
 */
describe("Row-Level Security", () => {
  let pool: pg.Pool;
  let db: Database;
  let colibri: string;
  let sol: string;

  beforeAll(async () => {
    ({ pool, db } = createTestDatabase());
    await resetDatabase(db);
    const all = await db.select({ id: hotels.id, name: hotels.name }).from(hotels);
    colibri = all.find((hotel) => hotel.name === "sample_colibri")?.id ?? "";
    sol = all.find((hotel) => hotel.name !== "sample_colibri")?.id ?? "";
  });

  afterAll(() => pool.end());

  const countAll = async (tx: Pick<Database, "execute">, table: string) => {
    const result = await tx.execute<{ n: number }>(
      sql.raw(`select count(*)::int as n from ${table}`),
    );
    return result.rows[0]?.n ?? -1;
  };

  it("una consulta sin filtro solo ve las filas del hotel de la transacción", async () => {
    // Sin RLS (la conexión de administración) se ven los dos hoteles.
    const everyone = await countAll(db, "reservations");
    const inColibri = await withHotel(db, colibri, (tx) => countAll(tx, "reservations"));
    const inSol = await withHotel(db, sol, (tx) => countAll(tx, "reservations"));
    expect(inColibri).toBeGreaterThan(0);
    expect(inSol).toBeGreaterThan(0);
    expect(inColibri + inSol).toBe(everyone);
    // Las noches, que no tienen hotel_id, también: se ven solo las de reservas visibles.
    const nights = await withHotel(db, sol, (tx) => countAll(tx, "reservation_nights"));
    const solNights = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from reservation_nights n
      join reservations r on r.id = n.reservation_id where r.hotel_id = ${sol}`);
    expect(nights).toBe(solNights.rows[0]?.n);
  });

  it("no deja escribir en otro hotel", async () => {
    const [type] = await db
      .select({ id: reservations.roomTypeId })
      .from(reservations)
      .where(sql`${reservations.hotelId} = ${sol}`)
      .limit(1);
    const write = withHotel(db, colibri, (tx) =>
      tx.insert(rooms).values({ hotelId: sol, roomTypeId: type?.id ?? "", number: "RLS-1" }),
    );
    await expect(write).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("sin hotel fijado no se ve nada (en lugar de verlo todo)", async () => {
    const seen = await db.transaction(async (tx) => {
      await tx.execute(sql.raw(`set local role ${APP_ROLE}`));
      return countAll(tx, "reservations");
    });
    expect(seen).toBe(0);
  });

  it("el hotel y el rol no se quedan pegados a la conexión del pool", async () => {
    await withHotel(db, colibri, (tx) => countAll(tx, "reservations"));
    const result = await db.execute<{ role: string; hotel: string | null }>(
      sql`select current_user as role, nullif(current_setting('app.hotel_id', true), '') as hotel`,
    );
    expect(result.rows[0]?.role).not.toBe(APP_ROLE);
    expect(result.rows[0]?.hotel).toBeNull();
  });

  describe("tablas de identidad (privilegio mínimo)", () => {
    const rejects = (run: Promise<unknown>) =>
      expect(run).rejects.toMatchObject({ cause: { code: "42501" } });

    it("nunca deja leer el hash de las contraseñas", async () => {
      await rejects(
        withHotel(db, colibri, (tx) => tx.execute(sql`select password_hash from users`)),
      );
    });

    it("solo ve a las personas, membresías, sesiones y hotel de su hotel", async () => {
      const seen = await withHotel(db, sol, async (tx) => ({
        hotels: await countAll(tx, "hotels"),
        memberships: await countAll(tx, "memberships"),
        users: await countAll(tx, "users"),
      }));
      const solMembers = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from memberships where hotel_id = ${sol}`,
      );
      expect(seen.hotels).toBe(1);
      expect(seen.memberships).toBe(solMembers.rows[0]?.n);
      expect(seen.users).toBe(solMembers.rows[0]?.n);
    });

    it("no crea ni borra hoteles, ni da acceso, ni crea sesiones", async () => {
      await rejects(
        withHotel(db, colibri, (tx) =>
          tx.execute(sql`insert into hotels (name, legal_name, tax_id) values ('x', 'x', 'x')`),
        ),
      );
      await rejects(withHotel(db, colibri, (tx) => tx.execute(sql`delete from hotels`)));
      await rejects(
        withHotel(db, colibri, (tx) => tx.execute(sql`update memberships set role = 'owner'`)),
      );
      await rejects(
        withHotel(db, colibri, (tx) => tx.execute(sql`update users set email = 'x@x.test'`)),
      );
      await rejects(
        withHotel(db, colibri, (tx) =>
          tx.execute(
            sql`insert into sessions (token_hash, user_id, hotel_id, expires_at) select 'x', user_id, hotel_id, now() from memberships limit 1`,
          ),
        ),
      );
    });

    it("puede cambiar el idioma de las personas de su hotel, y nada más de ellas", async () => {
      const changed = await withHotel(db, colibri, (tx) =>
        tx.execute(
          sql`update users set locale = 'en' where email = 'recepcion@samplecolibri.test'`,
        ),
      );
      expect(changed.rowCount).toBe(1);
      // De otro hotel: la fila ni se ve, así que no se toca.
      const other = await withHotel(db, colibri, (tx) =>
        tx.execute(sql`update users set locale = 'en' where email = 'direccion@hostalsol.test'`),
      );
      expect(other.rowCount).toBe(0);
    });
  });
});
