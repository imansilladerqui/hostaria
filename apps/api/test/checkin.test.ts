import { addDays, type GuestInput, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, eq, gt, isNotNull, lte } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { guests, hotels, reservations } from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");
const adult: GuestInput = {
  firstName: "John",
  lastName1: "Smith",
  lastName2: null,
  birthDate: "1985-04-12",
  sex: "male",
  nationality: "GBR",
  documentType: "passport",
  documentNumber: "P1234567",
  documentSupport: null,
  email: null,
  phone: null,
  address: "1 High Street",
  city: "London",
  postalCode: "N1 1AA",
  country: "GBR",
};

describe("check-in online", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let reception: TestAgent;
  let stay: typeof reservations.$inferSelect;

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  beforeEach(async () => {
    await resetDatabase(db);
    reception = await loginAs(app, "recepcion@samplecolibri.test");
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    const [row] = await db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.hotelId, hotel?.id ?? ""),
          eq(reservations.status, "checked_in"),
          isNotNull(reservations.roomId),
          lte(reservations.checkIn, addDays(today, -1)),
          gt(reservations.checkOut, addDays(today, 1)),
        ),
      )
      .limit(1);
    if (!row) throw new Error("El seed no tiene una estancia en curso");
    await db.update(reservations).set({ status: "confirmed" }).where(eq(reservations.id, row.id));
    stay = row;
  });

  const travellers = () =>
    Array.from({ length: stay.adults + stay.children }, (_, index) => ({
      ...adult,
      documentNumber: `P000000${index}`,
    }));
  const anyone = () => request(app.getHttpServer());
  const link = async () =>
    (await reception.post(`/api/reservations/${stay.id}/checkin-link`).expect(200)).body
      .token as string;

  it("el enlace es siempre el mismo y abre la reserva sin datos personales", async () => {
    const token = await link();
    expect(await link()).toBe(token);
    const opened = await anyone().post("/api/public/checkin/open").send({ token }).expect(200);
    expect(opened.body).toMatchObject({ checkIn: stay.checkIn, submitted: false });
    expect(JSON.stringify(opened.body)).not.toContain(stay.guestName);
  });

  it("lo que envía el huésped llega a recepción y se borra al hacer el check-in", async () => {
    const token = await link();
    const before = await db.select().from(guests);
    await anyone().post("/api/public/checkin").send({ token, guests: travellers() }).expect(204);
    // Aún no hay fichas: las crea recepción al comprobar.
    expect(await db.select().from(guests)).toHaveLength(before.length);
    const seen = await reception.get(`/api/reservations/${stay.id}/guests`).expect(200);
    expect(seen.body.online).toHaveLength(stay.adults + stay.children);
    const detail = await reception.get(`/api/reservations/${stay.id}`).expect(200);
    expect(detail.body.onlineCheckinAt).not.toBeNull();

    await reception
      .post(`/api/reservations/${stay.id}/check-in`)
      .send({ guests: seen.body.online })
      .expect(200);
    const [after] = await db.select().from(reservations).where(eq(reservations.id, stay.id));
    expect(after?.onlineCheckin).toBeNull();
    // Con el check-in hecho, el enlace ya no sirve.
    await anyone().post("/api/public/checkin/open").send({ token }).expect(410);
  });

  it("pide a todos los viajeros", async () => {
    const token = await link();
    const response = await anyone()
      .post("/api/public/checkin")
      .send({ token, guests: [...travellers(), { ...adult, documentNumber: "P9999999" }] })
      .expect(422);
    expect(response.body.code).toBe("travellers");
  });

  it("un enlace inventado no vale, y otro hotel o limpieza no lo crean", async () => {
    await anyone()
      .post("/api/public/checkin/open")
      .send({ token: "x".repeat(43) })
      .expect(404);
    const sol = await loginAs(app, "direccion@hostalsol.test");
    await sol.post(`/api/reservations/${stay.id}/checkin-link`).expect(404);
    await anyone().post(`/api/reservations/${stay.id}/checkin-link`).expect(401);
  });
});
