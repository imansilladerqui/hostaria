import { addDays, type GuestInput, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, eq, gt, isNotNull, lte } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import {
  guests,
  hotels,
  reservationGuests,
  reservationNights,
  reservations,
} from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");

// viajeros inventados para los tests (el DNI es válido de ejemplo).
const ana: GuestInput = {
  firstName: "Ana",
  lastName1: "García",
  lastName2: "López",
  birthDate: "1985-04-12",
  sex: "female",
  nationality: "ESP",
  documentType: "dni",
  documentNumber: "12345678Z",
  documentSupport: null,
  email: "ana@example.test",
  phone: null,
  address: "Calle Mayor 1",
  city: "Madrid",
  postalCode: "28013",
  country: "ESP",
};
const child: GuestInput = {
  ...ana,
  firstName: "Leo",
  birthDate: addDays(today, -365 * 6),
  documentType: null,
  documentNumber: null,
  email: null,
};
const john: GuestInput = {
  ...ana,
  firstName: "John",
  lastName1: "Smith",
  lastName2: null,
  nationality: "GBR",
  documentType: "passport",
  documentNumber: "P1234567",
  country: "GBR",
};

describe("huéspedes y check-in", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let reception: TestAgent;
  let colibri: string;
  /** Una reserva que duerme hoy, con habitación, puesta como «confirmada» (aún sin check-in). */
  let stay: { id: string; adults: number; children: number; checkOut: string };

  const travellers = (count: number) =>
    [ana, john, child, { ...john, firstName: "Jane", documentNumber: "P7654321" }].slice(0, count);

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
    colibri = hotel?.id ?? "";
    const [row] = await db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.hotelId, colibri),
          eq(reservations.status, "checked_in"),
          isNotNull(reservations.roomId),
          lte(reservations.checkIn, addDays(today, -1)),
          gt(reservations.checkOut, addDays(today, 1)),
        ),
      )
      .limit(1);
    if (!row) throw new Error("El seed no tiene una estancia en curso");
    await db.update(reservations).set({ status: "confirmed" }).where(eq(reservations.id, row.id));
    stay = { id: row.id, adults: row.adults, children: row.children, checkOut: row.checkOut };
  });

  const checkIn = (body = { guests: travellers(stay.adults + stay.children) }) =>
    reception.post(`/api/reservations/${stay.id}/check-in`).send(body);

  it("el check-in guarda a los viajeros", async () => {
    const response = await checkIn().expect(200);
    expect(response.body.status).toBe("checked_in");

    const detail = await reception.get(`/api/reservations/${stay.id}/guests`).expect(200);
    expect(detail.body.guests[0]).toMatchObject({ firstName: "Ana", isHolder: true });
    expect(detail.body.guests).toHaveLength(stay.adults + stay.children);
  });

  it("la ficha que creó una reserva importada se completa en el check-in, sin duplicarse", async () => {
    // Lo que deja la importación: el titular con nombre y contacto, sin datos de viajero.
    await db.delete(reservationGuests).where(eq(reservationGuests.reservationId, stay.id));
    const [pending] = await db
      .insert(guests)
      .values({ hotelId: colibri, firstName: "Ana", lastName1: "García", email: ana.email })
      .returning({ id: guests.id });
    if (!pending) throw new Error("sin ficha");
    await db
      .insert(reservationGuests)
      .values({ hotelId: colibri, reservationId: stay.id, guestId: pending.id, position: 0 });
    const before = (await db.select({ id: guests.id }).from(guests)).length;

    await checkIn().expect(200);

    const [holder] = await db.select().from(guests).where(eq(guests.id, pending.id));
    expect(holder).toMatchObject({ birthDate: ana.birthDate, nationality: "ESP", city: "Madrid" });
    // Los demás viajeros son fichas nuevas; la del titular es la misma de antes.
    const after = (await db.select({ id: guests.id }).from(guests)).length;
    expect(after).toBe(before + stay.adults + stay.children - 1);
  });

  it("cuenta a todos los viajeros", async () => {
    const response = await checkIn({ guests: [] }).expect(400);
    expect(response.body.code).toBe("invalidData");
    const short = await checkIn({ guests: travellers(stay.adults + stay.children + 1) }).expect(
      422,
    );
    expect(short.body.problems[0]).toMatchObject({ code: "travellerCount" });
  });

  it("pide documento desde los 14 años y la letra del DNI correcta", async () => {
    const adultWithout = { ...ana, documentType: null, documentNumber: null };
    const count = stay.adults + stay.children;
    const missing = await checkIn({
      guests: [adultWithout, ...travellers(count).slice(1)],
    }).expect(422);
    expect(missing.body.problems).toContainEqual({ code: "documentRequired", index: 0 });

    const wrong = await checkIn({
      guests: [{ ...ana, documentNumber: "12345678A" }, ...travellers(count).slice(1)],
    }).expect(400);
    expect(wrong.body.code).toBe("invalidData");
  });

  it("no hace el check-in sin habitación", async () => {
    await db.update(reservations).set({ roomId: null }).where(eq(reservations.id, stay.id));
    const response = await checkIn().expect(409);
    expect(response.body.code).toBe("checkIn.noRoom");
  });

  it("quien vuelve no se duplica: su documento lo identifica", async () => {
    await checkIn().expect(200);
    await checkIn().expect(409); // ya está alojado
    const people = await db.select().from(guests).where(eq(guests.documentNumber, "12345678Z"));
    expect(people).toHaveLength(1);

    const found = await reception.get("/api/guests?q=garcia").expect(200);
    expect(found.body[0]).toMatchObject({ lastName1: "García", stays: 1 });
    const byDocument = await reception.get("/api/guests?q=12345678").expect(200);
    expect(byDocument.body).toHaveLength(1);
    // La lista no vuelca la ficha: ni nacimiento, ni dirección, ni contacto.
    expect(byDocument.body[0]).not.toHaveProperty("birthDate");
    expect(byDocument.body[0]).not.toHaveProperty("address");
    expect(byDocument.body[0]).not.toHaveProperty("email");
    // Un «%» busca un «%», no «cualquier documento».
    expect((await reception.get("/api/guests?q=%25").expect(200)).body).toEqual([]);
  });

  it("limpieza no ve datos personales", async () => {
    const cleaning = await loginAs(app, "limpieza@samplecolibri.test");
    await cleaning.get("/api/guests").expect(403);
    await cleaning.get(`/api/reservations/${stay.id}/guests`).expect(403);
  });

  it("la ficha se completa fuera del check-in: el DNI de una reserva importada", async () => {
    const [pending] = await db
      .insert(guests)
      .values({
        hotelId: colibri,
        firstName: "Óscar",
        lastName1: "Castro",
        email: "o@example.test",
      })
      .returning({ id: guests.id });
    if (!pending) throw new Error("sin ficha");
    const url = `/api/guests/${pending.id}`;

    // Solo cambia lo que viene; el número se normaliza.
    const saved = await reception
      .patch(url)
      .send({ documentType: "dni", documentNumber: "12.345.678-z", nationality: "esp" })
      .expect(200);
    expect(saved.body).toMatchObject({
      documentType: "dni",
      documentNumber: "12345678Z",
      nationality: "ESP",
      email: "o@example.test",
    });
    expect((await reception.get(url).expect(200)).body).toMatchObject({ firstName: "Óscar" });

    // La letra se comprueba; un tipo sin número no vale; quitar el tipo quita el número.
    const wrong = await reception.patch(url).send({ documentNumber: "12345678A" }).expect(422);
    expect(wrong.body.code).toBe("documentInvalid");
    const half = await reception
      .patch(url)
      .send({ documentType: "passport", documentNumber: null })
      .expect(422);
    expect(half.body.code).toBe("documentIncomplete");
    expect(
      (await reception.patch(url).send({ documentType: null }).expect(200)).body,
    ).toMatchObject({
      documentType: null,
      documentNumber: null,
    });

    // El documento identifica a la persona: no puede ser el de otra ficha.
    await checkIn().expect(200);
    const taken = await reception
      .patch(url)
      .send({ documentType: "dni", documentNumber: ana.documentNumber })
      .expect(409);
    expect(taken.body.code).toBe("guestDocumentTaken");

    await (await loginAs(app, "limpieza@samplecolibri.test")).patch(url).send({}).expect(403);
    await (await loginAs(app, "direccion@hostalsol.test")).get(url).expect(404);
  });

  it("otro hotel no ve a los huéspedes", async () => {
    await checkIn().expect(200);
    const sol = await loginAs(app, "direccion@hostalsol.test");
    expect((await sol.get("/api/guests?q=garcia").expect(200)).body).toEqual([]);
    await sol.get(`/api/reservations/${stay.id}/guests`).expect(404);
  });

  it("el check-out anticipado acorta la estancia y cobra solo lo dormido", async () => {
    await checkIn().expect(200);
    const response = await reception.post(`/api/reservations/${stay.id}/check-out`).expect(200);
    expect(response.body).toMatchObject({ status: "checked_out", checkOut: today });
    const nights = await db
      .select()
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, stay.id));
    expect(nights.every((night) => night.date < today)).toBe(true);
    expect(response.body.totalCents).toBe(nights.reduce((sum, n) => sum + n.amountCents, 0));
    await reception.post(`/api/reservations/${stay.id}/check-out`).expect(409);
  });
});
