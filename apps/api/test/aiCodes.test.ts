import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProposalProblem, resolveOperation } from "../src/ai/aiTools.js";
import type { Database } from "../src/db/client.js";
import { withHotel } from "../src/db/hotelScope.js";
import { hotels, ratePlans, reservations, rooms, roomTypes } from "../src/db/schema.js";
import { createTestDatabase, resetDatabase } from "./testApp.js";

describe("la IA escribe lo que ve en pantalla donde la API pide un id", () => {
  let pool: pg.Pool;
  let db: Database;
  let hotelId: string;

  beforeAll(async () => {
    ({ pool, db } = createTestDatabase());
    await resetDatabase(db);
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    hotelId = hotel?.id ?? "";
  });

  afterAll(async () => {
    await pool.end();
  });

  it("plan, tipo y habitación por su código, nombre o número", async () => {
    const [plan] = await db.select().from(ratePlans).where(eq(ratePlans.hotelId, hotelId)).limit(1);
    const [type] = await db.select().from(roomTypes).where(eq(roomTypes.hotelId, hotelId)).limit(1);
    const [room] = await db
      .select()
      .from(rooms)
      .where(eq(rooms.roomTypeId, type?.id ?? ""))
      .limit(1);
    if (!plan || !type || !room) throw new Error("El seed no tiene catálogo");
    const call = await withHotel(db, hotelId, (tx) =>
      resolveOperation(tx as unknown as Database, hotelId, {
        operation: "POST /api/reservations",
        body: {
          ratePlanId: plan.code.toLowerCase(),
          roomTypeId: type.name,
          roomId: room.number,
          guestName: "Marta Prueba",
        },
      }),
    );
    expect(call.body).toMatchObject({ ratePlanId: plan.id, roomTypeId: type.id, roomId: room.id });
  });

  it("frases de recepción: código de reserva en la ruta, habitación con artículo, tipo sin tildes", async () => {
    const [type] = await db.select().from(roomTypes).where(eq(roomTypes.hotelId, hotelId)).limit(1);
    const [room] = await db
      .select()
      .from(rooms)
      .where(eq(rooms.roomTypeId, type?.id ?? ""))
      .limit(1);
    const [stay] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.hotelId, hotelId))
      .limit(1);
    if (!type || !room || !stay) throw new Error("El seed no tiene datos");
    const code = `r-${stay.code}`;
    const viaRoute = await withHotel(db, hotelId, (tx) =>
      resolveOperation(tx as unknown as Database, hotelId, {
        operation: "POST /api/reservations/{id}/move",
        params: { id: code },
        body: { roomId: `la ${room.number}`, roomTypeId: type.name.toUpperCase() },
      }),
    );
    expect(viaRoute.params.id).toBe(stay.id);
    expect(viaRoute.body).toMatchObject({ roomId: room.id, roomTypeId: type.id });
    // Y una habitación por su número en la ruta.
    const viaRoom = await withHotel(db, hotelId, (tx) =>
      resolveOperation(tx as unknown as Database, hotelId, {
        operation: "PATCH /api/rooms/{id}",
        params: { id: `hab. ${room.number}` },
        body: { floor: 1 },
      }),
    );
    expect(viaRoom.params.id).toBe(room.id);
  });

  it("un código de reserva que aquí no existe no se propone", async () => {
    await expect(
      withHotel(db, hotelId, (tx) =>
        resolveOperation(tx as unknown as Database, hotelId, {
          operation: "POST /api/reservations/{id}/cancel",
          params: { id: "R-999999" },
        }),
      ),
    ).rejects.toThrow(ProposalProblem);
  });

  it("si no existe, lo explica y no propone nada", async () => {
    await expect(
      withHotel(db, hotelId, (tx) =>
        resolveOperation(tx as unknown as Database, hotelId, {
          operation: "POST /api/reservations",
          body: { ratePlanId: "NOEXISTE" },
        }),
      ),
    ).rejects.toThrow(ProposalProblem);
  });
});
