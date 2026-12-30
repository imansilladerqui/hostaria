import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BookingService } from "../src/booking/booking.service.js";
import { PAYMENT_CLIENT } from "../src/booking/paymentClient.js";
import type { Database } from "../src/db/client.js";
import { hotels, reservations } from "../src/db/schema.js";
import type { SimulatedPaymentClient } from "./simulators/payments.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");
const stay = { checkIn: addDays(today, 90), checkOut: addDays(today, 92), adults: 1 };
const guest = {
  guestName: "Marta Soler",
  guestEmail: "marta@correo.test",
  guestPhone: "600 000 000",
};

describe("reserva y pago online", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const payments = () => app.get<SimulatedPaymentClient>(PAYMENT_CLIENT);
  const anyone = () => request(app.getHttpServer());

  beforeEach(async () => {
    await resetDatabase(db);
    payments().clear();
    owner = await loginAs(app, "direccion@samplecolibri.test");
  });

  /** Alta de cobros, dirección elegida y venta abierta. */
  const open = async () => {
    await owner.post("/api/booking/payments").expect(200);
    await owner
      .patch("/api/booking")
      .send({ enabled: true, slug: "colibri", city: "Barcelona" })
      .expect(200);
  };

  const offers = async () =>
    (await anyone().post("/api/public/hotels/colibri/search").send(stay).expect(200)).body;

  const book = async (status = 201) => {
    const [offer] = await offers();
    return anyone()
      .post("/api/public/hotels/colibri/bookings")
      .send({ ...stay, ...guest, roomTypeId: offer.roomTypeId, ratePlanId: offer.ratePlanId })
      .expect(status);
  };

  const last = async () => {
    const reference = payments().checkouts.at(-1)?.reference ?? "";
    const [row] = await db.select().from(reservations).where(eq(reservations.id, reference));
    if (!row) throw new Error("Sin reserva");
    return row;
  };

  const status = async () =>
    (
      await anyone()
        .post("/api/public/bookings/status")
        .send({ token: (await last()).onlineCheckinToken })
        .expect(200)
    ).body;

  it("sin activar no hay página, y solo dirección la activa", async () => {
    await anyone().get("/api/public/hotels/colibri").expect(404);
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/booking").expect(403);
    await open();
    const settings = await owner.get("/api/booking").expect(200);
    expect(settings.body).toMatchObject({ payments: "ready", enabled: true });
    expect(settings.body.url).toContain("/reservar/colibri");
    await anyone().get("/api/public/hotels/colibri").expect(200);
  });

  it("dos hoteles no comparten dirección", async () => {
    await open();
    const other = await loginAs(app, "direccion@hostalsol.test");
    const response = await other
      .patch("/api/booking")
      .send({ enabled: false, slug: "colibri", city: "Vigo" })
      .expect(409);
    expect(response.body.code).toBe("slugTaken");
  });

  it("reservar guarda la habitación y cobra sin comisión; al pagar queda confirmada", async () => {
    await open();
    const created = await book();
    expect(created.body.paymentUrl).toContain("https://pagos.test/");
    expect(payments().checkouts.at(-1)).toMatchObject({
      feeCents: 0,
      amountCents: created.body.totalCents,
    });
    expect(await last()).toMatchObject({ source: "web", status: "confirmed", paidAt: null });
    expect((await status()).status).toBe("pending");

    payments().settle("paid");
    expect((await status()).status).toBe("paid");
    expect((await last()).paidAt).not.toBeNull();
  });

  it("si el cobro caduca, la habitación se libera", async () => {
    await open();
    await book();
    payments().settle("expired");
    expect((await status()).status).toBe("expired");
    expect(await last()).toMatchObject({ status: "cancelled", cancellationFeeCents: null });
  });

  it("la revisión periódica libera lo vencido de quien no volvió", async () => {
    await open();
    await book();
    await db
      .update(reservations)
      .set({ paymentDueAt: new Date(Date.now() - 60_000) })
      .where(eq(reservations.id, (await last()).id));
    await app.get(BookingService).sweep();
    expect((await last()).status).toBe("cancelled");
  });

  it("si no se puede cobrar, no queda ninguna reserva ocupando sitio", async () => {
    await open();
    payments().down = true;
    const before = await db.select().from(reservations);
    await book(502);
    const after = await db.select().from(reservations);
    const added = after.filter((row) => !before.some((old) => old.id === row.id));
    expect(added.map((row) => row.status)).toEqual(["cancelled"]);
  });

  it("no vende fechas pasadas ni un hotel dado de baja", async () => {
    await open();
    await anyone()
      .post("/api/public/hotels/colibri/search")
      .send({ ...stay, checkIn: addDays(today, -2) })
      .expect(422);
    await db
      .update(hotels)
      .set({ suspendedAt: new Date() })
      .where(eq(hotels.bookingSlug, "colibri"));
    await anyone().post("/api/public/hotels/colibri/search").send(stay).expect(404);
  });

  it("un asistente busca, ve habitaciones y prepara la reserva con la comisión de IA", async () => {
    await open();
    const rpc = (method: string, params?: object) =>
      anyone().post("/api/mcp").send({ jsonrpc: "2.0", id: 1, method, params }).expect(200);
    const call = async (name: string, args: object) => {
      const { body } = await rpc("tools/call", { name, arguments: args });
      const text = body.result.content[0].text;
      return { failed: !!body.result.isError, data: body.result.isError ? text : JSON.parse(text) };
    };

    const hello = await rpc("initialize", { protocolVersion: "2025-03-26" });
    expect(hello.body.result).toMatchObject({ protocolVersion: "2025-03-26" });
    await anyone()
      .post("/api/mcp")
      .send({ jsonrpc: "2.0", method: "notifications/initialized" })
      .expect(202);
    const tools = await rpc("tools/list");
    expect(tools.body.result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      "search_hotels",
      "get_rooms",
      "book_room",
    ]);

    const found = await call("search_hotels", { city: "barcelona" });
    expect(found.data).toEqual([expect.objectContaining({ hotel: "colibri" })]);
    const rooms = await call("get_rooms", { hotel: "colibri", ...stay });
    const [offer] = rooms.data.rooms;
    const booked = await call("book_room", {
      hotel: "colibri",
      ...stay,
      ...guest,
      roomTypeId: offer.roomTypeId,
      ratePlanId: offer.ratePlanId,
    });
    expect(booked.data.paymentUrl).toContain("https://pagos.test/");
    expect(payments().checkouts.at(-1)?.feeCents).toBe(Math.round(offer.totalCents * 0.04));
    expect(await last()).toMatchObject({ source: "ai", paidAt: null });

    expect((await call("get_rooms", { hotel: "no-existe", ...stay })).failed).toBe(true);
    expect((await call("get_rooms", { hotel: "colibri" })).failed).toBe(true);
    const unknown = await rpc("resources/list");
    expect(unknown.body.error.code).toBe(-32601);
  });
});
