import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { reservations } from "../src/db/schema.js";
import { TEST_PASSWORD } from "./fixtures.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

type Agent = TestAgent;

const today = todayIn("Europe/Madrid");
/** Más allá de las reservas del seed (hasta +275 días) pero con precios (hasta +364). */
const FREE = addDays(today, 300);

const idOf = async (agent: Agent, path: string, field: "code" | "number", value: string) => {
  const items = (await agent.get(path).expect(200)).body as Record<string, string>[];
  const found = items.find((item) => item[field] === value);
  if (!found?.id) throw new Error(`No hay ${value} en ${path}`);
  return found.id;
};

describe("reservas", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let reception: Agent;
  let ids: {
    suite: string;
    dbl: string;
    dbs: string;
    flex: string;
    nrf: string;
    room306: string;
    room307: string;
  };

  const book = (agent: Agent, overrides: Record<string, unknown> = {}) =>
    agent.post("/api/reservations").send({
      roomTypeId: ids.suite,
      ratePlanId: ids.flex,
      checkIn: FREE,
      checkOut: addDays(FREE, 3),
      adults: 2,
      guestName: "Ada Lovelace",
      ...overrides,
    });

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
    ids = {
      suite: await idOf(reception, "/api/room-types", "code", "SUI"),
      dbl: await idOf(reception, "/api/room-types", "code", "DBL"),
      dbs: await idOf(reception, "/api/room-types", "code", "DBS"),
      flex: await idOf(reception, "/api/rate-plans", "code", "FLEX"),
      nrf: await idOf(reception, "/api/rate-plans", "code", "NRF"),
      room306: await idOf(reception, "/api/rooms", "number", "306"),
      room307: await idOf(reception, "/api/rooms", "number", "307"),
    };
  });

  it("no vende más suites de las que hay aunque lleguen 50 reservas a la vez", async () => {
    // Servidor de verdad escuchando en un puerto: 50 peticiones HTTP en paralelo, cada una
    // con su conexión, compitiendo por las 3 suites de las mismas noches.
    await app.listen(0);
    const url = await app.getUrl();
    const agent = request.agent(url);
    await agent
      .post("/api/auth/login")
      .send({ email: "recepcion@samplecolibri.test", password: TEST_PASSWORD })
      .expect(204);

    const responses = await Promise.all(
      Array.from({ length: 50 }, (_, index) =>
        agent.post("/api/reservations").send({
          roomTypeId: ids.suite,
          ratePlanId: ids.flex,
          checkIn: FREE,
          checkOut: addDays(FREE, 2),
          adults: 2,
          guestName: `Huésped ${index}`,
        }),
      ),
    );

    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(3);
    expect(statuses.filter((status) => status === 409)).toHaveLength(47);
    const saved = await db.select().from(reservations).where(eq(reservations.checkIn, FREE));
    expect(saved).toHaveLength(3);
  });

  it("crea una reserva con el precio de cada noche y la política copiada", async () => {
    const created = await book(reception, { ratePlanId: ids.nrf }).expect(201);

    expect(created.body).toMatchObject({
      status: "confirmed",
      source: "direct",
      nights: 3,
      roomId: null,
      code: expect.stringMatching(/^R-\d{4,}$/),
    });
    expect(created.body.nightly).toHaveLength(3);
    const sum = created.body.nightly.reduce(
      (total: number, night: { amountCents: number }) => total + night.amountCents,
      0,
    );
    expect(created.body.totalCents).toBe(sum);
    expect(created.body.cancellationPolicy).toEqual({
      freeCancellationDays: null,
      penalty: "full_stay",
    });
  });

  it("mantiene el precio pactado aunque el hotel cambie la tarifa después", async () => {
    const created = await book(reception).expect(201);
    const owner = await loginAs(app, "direccion@samplecolibri.test");
    await owner
      .put("/api/rates")
      .send({
        ratePlanId: ids.flex,
        roomTypeIds: [ids.suite],
        from: FREE,
        to: addDays(FREE, 2),
        amountCents: 99900,
      })
      .expect(200);

    const detail = await reception.get(`/api/reservations/${created.body.id}`).expect(200);
    expect(detail.body.totalCents).toBe(created.body.totalCents);
  });

  it("no deja dos reservas en la misma habitación y noche (restricción de exclusión)", async () => {
    await book(reception, { roomId: ids.room306 }).expect(201);
    const clash = await book(reception, {
      roomId: ids.room306,
      checkIn: addDays(FREE, 2),
      checkOut: addDays(FREE, 4),
    }).expect(409);
    expect(clash.body.message).toBe("Esa habitación ya está ocupada en alguna de esas noches");
  });

  it("permite que una reserva salga el mismo día que llega la siguiente", async () => {
    await book(reception, { roomId: ids.room306 }).expect(201);
    await book(reception, {
      roomId: ids.room306,
      checkIn: addDays(FREE, 3),
      checkOut: addDays(FREE, 5),
    }).expect(201);
  });

  it("no deja asignar una habitación de otro tipo", async () => {
    const dblRoom = await idOf(reception, "/api/rooms", "number", "101");
    const response = await book(reception, { roomId: dblRoom }).expect(400);
    expect(response.body.message).toBe(
      "Esa habitación no existe en este hotel o no es del tipo reservado",
    );
  });

  it("rechaza más personas de las que caben y fechas al revés", async () => {
    await book(reception, { adults: 5 }).expect(422);
    await book(reception, { checkOut: FREE }).expect(400);
  });

  it("no vende noches sin precio", async () => {
    const response = await book(reception, {
      checkIn: addDays(today, 364),
      checkOut: addDays(today, 366),
    }).expect(422);
    expect(response.body.nights).toEqual([addDays(today, 365)]);
  });

  it("mueve una reserva de fechas, recalcula el precio y comprueba la disponibilidad", async () => {
    const created = await book(reception, { roomId: ids.room306 }).expect(201);

    const moved = await reception
      .post(`/api/reservations/${created.body.id}/move`)
      .send({ checkIn: addDays(FREE, 10), checkOut: addDays(FREE, 12) })
      .expect(200);

    expect(moved.body).toMatchObject({
      checkIn: addDays(FREE, 10),
      nights: 2,
      roomId: ids.room306,
    });
    expect(moved.body.nightly.map((night: { date: string }) => night.date)).toEqual([
      addDays(FREE, 10),
      addDays(FREE, 11),
    ]);
  });

  it("al mover dentro de sus propias noches no choca consigo misma", async () => {
    const created = await book(reception, { roomId: ids.room306 }).expect(201);
    await reception
      .post(`/api/reservations/${created.body.id}/move`)
      .send({ checkOut: addDays(FREE, 4) })
      .expect(200);
  });

  it("cambia de habitación sin tocar el precio", async () => {
    const created = await book(reception, { roomId: ids.room306 }).expect(201);
    const moved = await reception
      .post(`/api/reservations/${created.body.id}/move`)
      .send({ roomId: ids.room307 })
      .expect(200);
    expect(moved.body).toMatchObject({ roomId: ids.room307, totalCents: created.body.totalCents });
  });

  it("cambiar de tipo deja la reserva sin habitación y vuelve a cotizar", async () => {
    const created = await book(reception, { roomId: ids.room306 }).expect(201);
    const moved = await reception
      .post(`/api/reservations/${created.body.id}/move`)
      .send({ roomTypeId: ids.dbs })
      .expect(200);
    expect(moved.body.roomId).toBeNull();
    expect(moved.body.totalCents).toBeLessThan(created.body.totalCents);
  });

  it("no deja mover a un tipo lleno", async () => {
    for (let index = 0; index < 3; index++) await book(reception).expect(201);
    const dbl = await book(reception, { roomTypeId: ids.dbl }).expect(201);
    await reception
      .post(`/api/reservations/${dbl.body.id}/move`)
      .send({ roomTypeId: ids.suite })
      .expect(409);
  });

  it("cancela gratis dentro de plazo y cobra la estancia en una no reembolsable", async () => {
    const flexible = await book(reception).expect(201);
    const nonRefundable = await book(reception, { ratePlanId: ids.nrf }).expect(201);

    const free = await reception.post(`/api/reservations/${flexible.body.id}/cancel`).expect(200);
    const charged = await reception
      .post(`/api/reservations/${nonRefundable.body.id}/cancel`)
      .expect(200);

    expect(free.body).toMatchObject({ status: "cancelled", cancellationFeeCents: 0 });
    expect(charged.body.cancellationFeeCents).toBe(nonRefundable.body.totalCents);
    await reception.post(`/api/reservations/${flexible.body.id}/cancel`).expect(409);
  });

  it("una cancelada libera su sitio", async () => {
    const created = await Promise.all([book(reception), book(reception), book(reception)]);
    await book(reception).expect(409);
    await reception.post(`/api/reservations/${created[0]?.body.id}/cancel`).expect(200);
    await book(reception).expect(201);
  });

  it("modifica los datos del huésped sin tocar fechas ni precio", async () => {
    const created = await book(reception).expect(201);
    const updated = await reception
      .patch(`/api/reservations/${created.body.id}`)
      .send({ guestEmail: "ADA@Example.test", notes: "Llega tarde" })
      .expect(200);
    expect(updated.body).toMatchObject({
      guestEmail: "ada@example.test",
      notes: "Llega tarde",
      totalCents: created.body.totalCents,
    });
  });

  it("no importa dos veces la misma reserva de un portal", async () => {
    const fromBooking = { source: "booking", externalRef: "BKG-123" };
    await book(reception, fromBooking).expect(201);
    const again = await book(reception, fromBooking).expect(409);
    expect(again.body.message).toBe("Esa reserva del portal ya está importada");
  });

  it("limpieza ve las reservas pero no las cambia", async () => {
    const housekeeping = await loginAs(app, "limpieza@samplecolibri.test");
    await housekeeping.get(`/api/reservations?from=${today}&to=${addDays(today, 7)}`).expect(200);
    await book(housekeeping).expect(403);
  });

  it("no enseña ni deja tocar reservas de otro hotel", async () => {
    const created = await book(reception).expect(201);
    const sol = await loginAs(app, "direccion@hostalsol.test");

    await sol.get(`/api/reservations/${created.body.id}`).expect(404);
    await sol.post(`/api/reservations/${created.body.id}/cancel`).expect(404);
    await sol
      .post(`/api/reservations/${created.body.id}/move`)
      .send({ checkOut: addDays(FREE, 5) })
      .expect(404);
    const listed = (
      await sol.get(`/api/reservations?from=${FREE}&to=${addDays(FREE, 3)}`).expect(200)
    ).body;
    expect(listed).toHaveLength(0);
  });

  it("no deja reservar con el tipo o el plan de otro hotel", async () => {
    const sol = await loginAs(app, "direccion@hostalsol.test");
    const solType = await idOf(sol, "/api/room-types", "code", "DBL");
    const solPlan = await idOf(sol, "/api/rate-plans", "code", "FLEX");
    await book(reception, { roomTypeId: solType }).expect(422);
    await book(reception, { ratePlanId: solPlan }).expect(422);
  });

  it("el planning cuenta las habitaciones libres por noche", async () => {
    await book(reception, { roomId: ids.room306 }).expect(201);
    await book(reception).expect(201);

    const planning = (
      await reception.get(`/api/planning?from=${FREE}&to=${addDays(FREE, 3)}`).expect(200)
    ).body;
    const suite = planning.roomTypes.find((type: { code: string }) => type.code === "SUI");
    expect(suite.rooms).toHaveLength(3);
    expect(suite.free.map((night: { free: number }) => night.free)).toEqual([1, 1, 1, 3]);
    expect(planning.reservations).toHaveLength(2);
  });

  it("el planning de hoy refleja el seed: huéspedes alojados y reservas sin habitación", async () => {
    const planning = (
      await reception.get(`/api/planning?from=${today}&to=${addDays(today, 20)}`).expect(200)
    ).body;
    const statuses = new Set(
      planning.reservations.map((reservation: { status: string }) => reservation.status),
    );
    expect(statuses.has("checked_in")).toBe(true);
    expect(
      planning.reservations.some(
        (reservation: { roomId: string | null }) => reservation.roomId === null,
      ),
    ).toBe(true);
    for (const type of planning.roomTypes) {
      for (const night of type.free) expect(night.free).toBeGreaterThanOrEqual(0);
    }
  });
});
