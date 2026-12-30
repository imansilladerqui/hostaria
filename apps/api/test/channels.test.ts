import { randomUUID } from "node:crypto";
import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, asc, eq, ne } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ChannelService } from "../src/channels/channel.service.js";
import { CHANNEL_CLIENT, type ChannelRevision } from "../src/channels/channelClient.js";
import { CHANNEL_HORIZON_DAYS } from "../src/channels/channelOutbox.js";
import { processChannelJob, toRanges } from "../src/channels/channelPush.js";
import type { Database } from "../src/db/client.js";
import {
  channelUpdates,
  dailyRates,
  hotels,
  ratePlans,
  reservations,
  rooms,
  roomTypes,
} from "../src/db/schema.js";
import { SimulatedChannelClient } from "./simulators/channel.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");
const ADMIN = "direccion@samplecolibri.test";
const PROPERTY = "prop-colibri-01";

describe("portales (Channex)", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;
  let colibri: string;
  let type: { id: string; rooms: number };
  let plan: string;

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
    client().clear();
    owner = await loginAs(app, "direccion@samplecolibri.test");
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    colibri = hotel?.id ?? "";
    const [first] = await db
      .select({ id: roomTypes.id })
      .from(roomTypes)
      .where(and(eq(roomTypes.hotelId, colibri), eq(roomTypes.active, true)))
      .orderBy(asc(roomTypes.sortOrder))
      .limit(1);
    const typeRooms = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.roomTypeId, first?.id ?? ""), eq(rooms.active, true)));
    type = { id: first?.id ?? "", rooms: typeRooms.length };
    const [firstPlan] = await db
      .select({ id: ratePlans.id })
      .from(ratePlans)
      .where(and(eq(ratePlans.hotelId, colibri), eq(ratePlans.active, true)))
      .limit(1);
    plan = firstPlan?.id ?? "";
  });

  const connect = (propertyId = PROPERTY) =>
    app.get(ChannelService).linkProperty(colibri, propertyId);

  const pending = () =>
    db
      .select()
      .from(channelUpdates)
      .where(and(eq(channelUpdates.hotelId, colibri), eq(channelUpdates.status, "pending")));

  const client = () => app.get<SimulatedChannelClient>(CHANNEL_CLIENT);

  /** Envía lo pendiente de un tipo, como haría el worker. */
  const push = async (target: SimulatedChannelClient = client()) => {
    for (const row of (await pending()).filter((update) => update.roomTypeId === type.id)) {
      await processChannelJob({ root: db, client: target }, { updateId: row.id, hotelId: colibri });
    }
  };

  const mapped = async () => {
    const [hotel] = await db.select().from(hotels).where(eq(hotels.id, colibri));
    const entry = hotel?.channelRooms[type.id];
    if (!entry) throw new Error("Tipo sin relacionar");
    return entry;
  };

  const revision = async (
    overrides: Partial<ChannelRevision> = {},
    stay: Partial<ChannelRevision["rooms"][number]> = {},
    rooms = 1,
  ): Promise<ChannelRevision> => {
    const entry = await mapped();
    return {
      id: randomUUID(),
      otaName: "Booking.com",
      otaReservationId: "4021938475",
      status: "new",
      receivedAt: "2026-01-01T10:00:00Z",
      currency: "EUR",
      guestName: "Lukas Schneider",
      guestEmail: "lukas@correo.test",
      rooms: Array.from({ length: rooms }, () => ({
        roomTypeId: entry.id,
        ratePlanId: entry.rates[plan] ?? null,
        checkIn: addDays(today, 40),
        checkOut: addDays(today, 43),
        adults: 1,
        children: 0,
        amountCents: 31_050,
        ...stay,
      })),
      ...overrides,
    };
  };

  const sell = async (value: ChannelRevision) => {
    client().sell(PROPERTY, value);
    return app.get(ChannelService).pull(colibri);
  };

  const fromOta = (otaReservationId: string) =>
    db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.hotelId, colibri),
          eq(reservations.source, "booking"),
          eq(reservations.externalRef, otaReservationId),
        ),
      );

  describe("hacia los portales", () => {
    it("sin Channex conectado, una reserva nueva no apunta nada que enviar", async () => {
      await owner
        .post("/api/reservations")
        .send({
          roomTypeId: type.id,
          ratePlanId: plan,
          checkIn: addDays(today, 50),
          checkOut: addDays(today, 52),
          adults: 1,
          guestName: "Sin portales",
        })
        .expect(201);
      expect(await pending()).toHaveLength(0);
    });

    it("al conectar, apunta el año entero de cada tipo activo", async () => {
      await connect();
      const rows = await pending();
      const types = await db
        .select()
        .from(roomTypes)
        .where(and(eq(roomTypes.hotelId, colibri), eq(roomTypes.active, true)));
      expect(rows).toHaveLength(types.length);
      expect(rows[0]).toMatchObject({
        dateFrom: today,
        dateTo: addDays(today, CHANNEL_HORIZON_DAYS),
      });
    });

    it("reservar, mover, cancelar y cambiar precios apuntan su tramo en la misma transacción", async () => {
      await connect();
      await db.delete(channelUpdates);
      const created = await owner
        .post("/api/reservations")
        .send({
          roomTypeId: type.id,
          ratePlanId: plan,
          checkIn: addDays(today, 50),
          checkOut: addDays(today, 52),
          adults: 1,
          guestName: "Con portales",
        })
        .expect(201);
      expect(await pending()).toMatchObject([
        { roomTypeId: type.id, dateFrom: addDays(today, 50), dateTo: addDays(today, 52) },
      ]);

      await owner
        .post(`/api/reservations/${created.body.id}/move`)
        .send({ checkIn: addDays(today, 60), checkOut: addDays(today, 61) })
        .expect(200);
      await owner.post(`/api/reservations/${created.body.id}/cancel`).expect(200);
      await owner
        .put("/api/rates")
        .send({
          ratePlanId: plan,
          roomTypeIds: [type.id],
          from: addDays(today, 70),
          to: addDays(today, 72),
          amountCents: 12_000,
          minStay: 1,
          weekdays: [],
        })
        .expect(200);
      const ranges = (await pending()).map((row) => [row.dateFrom, row.dateTo]);
      expect(ranges).toEqual(
        expect.arrayContaining([
          [addDays(today, 50), addDays(today, 52)], // la reserva nueva
          [addDays(today, 60), addDays(today, 61)], // a dónde se movió (y su cancelación)
          [addDays(today, 70), addDays(today, 73)], // los precios: la última noche incluida
        ]),
      );
      expect(ranges).toHaveLength(5);
    });

    it("si la reserva falla, tampoco queda nada que enviar (outbox)", async () => {
      await connect();
      await db.delete(channelUpdates);
      await owner
        .post("/api/reservations")
        .send({
          roomTypeId: type.id,
          ratePlanId: plan,
          checkIn: addDays(today, 50),
          checkOut: addDays(today, 52),
          adults: 12,
          guestName: "Demasiados",
        })
        .expect(422);
      expect(await pending()).toHaveLength(0);
    });

    it("el worker crea en Channex lo que falta y envía el estado; repetirlo no reenvía", async () => {
      await connect();
      const [row] = (await pending()).filter((update) => update.roomTypeId === type.id);
      if (!row) throw new Error("Sin tramo pendiente");
      const target = new SimulatedChannelClient();
      const deps = { root: db, client: target };
      await processChannelJob(deps, { updateId: row.id, hotelId: colibri });

      const [sent] = await db.select().from(channelUpdates).where(eq(channelUpdates.id, row.id));
      expect(sent).toMatchObject({ status: "sent", attempts: 1, lastError: null });
      const entry = await mapped();
      expect(target.roomTypes.get(entry.id)).toMatchObject({ rooms: type.rooms });
      // Lo publicado cubre el año y cuadra con el precio de cada noche.
      const night = addDays(today, 200);
      const covering = <T extends { from: string; to: string }>(ranges: T[]) =>
        ranges.filter((range) => range.from <= night && night <= range.to);
      expect(covering(target.availability)[0]?.available).toBeLessThanOrEqual(type.rooms);
      const [price] = await db
        .select()
        .from(dailyRates)
        .where(
          and(
            eq(dailyRates.roomTypeId, type.id),
            eq(dailyRates.ratePlanId, plan),
            eq(dailyRates.date, night),
          ),
        );
      expect(covering(target.rates)).toContainEqual(
        expect.objectContaining({
          ratePlanId: entry.rates[plan],
          amountCents: price?.amountCents,
          minStay: price?.minStay,
        }),
      );

      const calls = target.availability.length;
      await processChannelJob(deps, { updateId: row.id, hotelId: colibri });
      expect(target.availability).toHaveLength(calls);
    });

    it("las noches iguales y seguidas viajan en un solo tramo", () => {
      expect(
        toRanges([
          { date: "2027-01-30", value: 2 },
          { date: "2027-01-31", value: 2 },
          { date: "2027-02-01", value: 2 },
          { date: "2027-02-02", value: 1 },
          { date: "2027-02-04", value: 1 },
        ]),
      ).toEqual([
        { from: "2027-01-30", to: "2027-02-01", value: 2 },
        { from: "2027-02-02", to: "2027-02-02", value: 1 },
        { from: "2027-02-04", to: "2027-02-04", value: 1 },
      ]);
    });

    it("un hotel dado de baja manda el año sin habitaciones libres", async () => {
      await connect();
      await db.update(hotels).set({ suspendedAt: new Date() }).where(eq(hotels.id, colibri));
      const target = new SimulatedChannelClient();
      await push(target);
      expect(target.availability.length).toBeGreaterThan(0);
      expect(target.availability.every((range) => range.available === 0)).toBe(true);
    });

    it("un rechazo de Channex deja el envío fallido, y «reintentar» lo devuelve a la cola", async () => {
      await connect("rechazar");
      const [row] = await pending();
      if (!row) throw new Error("Sin tramo pendiente");
      const deps = { root: db, client: new SimulatedChannelClient() };
      await expect(processChannelJob(deps, { updateId: row.id, hotelId: colibri })).rejects.toThrow(
        "Propiedad no válida",
      );
      const status = await owner.get("/api/channel").expect(200);
      expect(status.body.updates).toMatchObject({ failed: 1, lastError: "Propiedad no válida" });

      const retried = await owner.post("/api/channel/updates/retry").expect(200);
      expect(retried.body.updates.failed).toBe(0);
    });
  });

  describe("desde los portales", () => {
    beforeEach(async () => {
      await connect();
      await push();
    });

    it("una reserva nueva entra con el precio del portal y queda confirmada en Channex", async () => {
      expect(await sell(await revision())).toEqual({ fetched: 1, applied: 1 });
      const [row] = await fromOta("4021938475");
      expect(row).toMatchObject({ totalCents: 31_050, status: "confirmed" });
      // Confirmada: ya no vuelve a llegar.
      expect(await app.get(ChannelService).pull(colibri)).toEqual({ fetched: 0, applied: 0 });
    });

    it("se aplica el último estado: modificar, descartar la revisión vieja y cancelar", async () => {
      await sell(await revision());
      await sell(
        await revision(
          { status: "modified", receivedAt: "2026-01-02T10:00:00Z" },
          { checkIn: addDays(today, 45), checkOut: addDays(today, 47), amountCents: 22_000 },
        ),
      );
      let [row] = await fromOta("4021938475");
      expect(row).toMatchObject({ checkIn: addDays(today, 45), totalCents: 22_000 });

      // La primera llega otra vez, tarde: no deshace la segunda.
      await sell(await revision());
      [row] = await fromOta("4021938475");
      expect(row?.checkIn).toBe(addDays(today, 45));

      await sell(await revision({ status: "cancelled", receivedAt: "2026-01-03T10:00:00Z" }));
      [row] = await fromOta("4021938475");
      expect(row?.status).toBe("cancelled");
    });

    it("cada habitación es una reserva, y la que se quita se cancela", async () => {
      expect(await sell(await revision({}, {}, 2))).toEqual({ fetched: 1, applied: 2 });
      expect((await fromOta("4021938475#2"))[0]?.status).toBe("confirmed");
      await sell(await revision({ status: "modified", receivedAt: "2026-01-02T10:00:00Z" }));
      expect((await fromOta("4021938475"))[0]?.status).toBe("confirmed");
      expect((await fromOta("4021938475#2"))[0]?.status).toBe("cancelled");
    });

    it("si el portal vende lo que ya no hay, la reserva entra marcada como overbooking", async () => {
      await db.update(rooms).set({ active: false }).where(eq(rooms.roomTypeId, type.id));
      await sell(await revision());
      expect(await fromOta("4021938475")).toHaveLength(1);
      const status = await owner.get("/api/channel").expect(200);
      expect(status.body.events[0]).toMatchObject({ outcome: "created", overbooked: true });
    });

    it("una habitación que no reconocemos no se confirma: sigue en la cola", async () => {
      expect(await sell(await revision({}, { roomTypeId: "otra" }))).toEqual({
        fetched: 1,
        applied: 0,
      });
      expect(await client().pendingRevisions(PROPERTY)).toHaveLength(1);
      await client().acknowledge((await client().pendingRevisions(PROPERTY))[0]?.id ?? "");
    });

    it("la reconciliación trae las reservas y queda apuntada", async () => {
      client().sell(PROPERTY, await revision({ otaName: "Expedia" }));
      const first = await owner.post("/api/channel/reconcile").expect(200);
      expect(first.body).toMatchObject({ fetched: 1, applied: 1 });
      const status = await owner.get("/api/channel").expect(200);
      expect(status.body.lastReconciliation).toMatchObject({ fetched: 1, applied: 1 });
      expect(status.body.events[0]).toMatchObject({ ota: "expedia", via: "reconcile" });
    });
  });

  it("la consola conecta un hotel una sola vez, y nadie más puede", async () => {
    const other = await loginAs(app, "direccion@hostalsol.test");
    await other.post(`/api/platform/hotels/${colibri}/channel`).expect(404);
    const admin = await loginAs(app, ADMIN);
    await admin.post(`/api/platform/hotels/${colibri}/channel`).expect(204);
    const [first] = await db.select().from(hotels).where(eq(hotels.id, colibri));
    await admin.post(`/api/platform/hotels/${colibri}/channel`).expect(204);
    const [second] = await db.select().from(hotels).where(eq(hotels.id, colibri));
    expect(first?.channexPropertyId).toBeTruthy();
    expect(second?.channexPropertyId).toBe(first?.channexPropertyId);
  });

  it("solo dirección ve y toca los portales, y una propiedad no se conecta a dos hoteles", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/channel").expect(403);
    await connect();
    const [other] = await db.select().from(hotels).where(ne(hotels.id, colibri)).limit(1);
    await expect(app.get(ChannelService).linkProperty(other?.id ?? "", PROPERTY)).rejects.toThrow();
  });
});
