import { eq, isNotNull } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { guests, invoices, platformEvents, reservations } from "../src/db/schema.js";
import { ANONYMIZED_NAME, anonymizeExpired } from "../src/privacy/retention.js";
import { createTestDatabase, resetDatabase } from "./testApp.js";

const yearsFromNow = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date;
};

describe("retención de datos de huéspedes (3 años, RD 933/2021)", () => {
  let pool: pg.Pool;
  let db: Database;

  beforeAll(async () => {
    ({ pool, db } = createTestDatabase());
    await resetDatabase(db);
  });
  afterAll(async () => {
    await pool.end();
  });

  it("dentro del plazo no toca nada ni deja rastro", async () => {
    const before = await db.select().from(guests);
    expect(await anonymizeExpired(db)).toEqual({ guests: 0, reservations: 0, hotels: 0 });
    expect(await db.select().from(guests)).toEqual(before);
    expect(await db.select().from(platformEvents)).toEqual([]);
  });

  it("pasado el plazo borra los datos personales y deja reservas e importes", async () => {
    const totals = (await db.select({ total: reservations.totalCents }).from(reservations)).map(
      (row) => row.total,
    );
    const invoicesBefore = await db.select().from(invoices);
    const result = await anonymizeExpired(db, yearsFromNow(4));
    expect(result.guests).toBeGreaterThan(0);
    expect(result.reservations).toBe(totals.length);

    for (const guest of await db.select().from(guests)) {
      expect(guest).toMatchObject({
        ...ANONYMIZED_NAME,
        documentNumber: null,
        birthDate: null,
        nationality: null,
        address: null,
        email: null,
      });
      expect(guest.anonymizedAt).not.toBeNull();
    }
    const stays = await db.select().from(reservations);
    expect(stays.every((stay) => stay.guestEmail === null && stay.notes === "")).toBe(true);
    expect(stays.map((stay) => stay.totalCents)).toEqual(totals);
    expect(await db.select().from(invoices)).toEqual(invoicesBefore);

    const [event] = await db
      .select()
      .from(platformEvents)
      .where(eq(platformEvents.action, "guests_anonymized"));
    expect(event?.actorName).toBe("hostar.ia");

    // Otra pasada no repite nada: lo anonimizado ya no cuenta.
    expect(await anonymizeExpired(db, yearsFromNow(4))).toMatchObject({
      guests: 0,
      reservations: 0,
    });
    expect(await db.select().from(guests).where(isNotNull(guests.anonymizedAt))).toHaveLength(
      result.guests,
    );
  });
});
