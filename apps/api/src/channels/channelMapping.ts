import { and, asc, eq, sql } from "drizzle-orm";
import type { Transaction } from "../db/hotelScope.js";
import { hotels, ratePlans, rooms, roomTypes } from "../db/schema.js";
import type { ChannelClient } from "./channelClient.js";

/** Qué es en Channex cada tipo de habitación nuestro y cada una de sus tarifas. */
export type ChannelRooms = Record<
  string,
  { id: string; rooms: number; rates: Record<string, string> }
>;

/**
 * Deja en Channex un tipo de habitación y sus planes activos, creando lo que falte. La fila
 * del hotel queda bloqueada hasta confirmar: dos envíos a la vez no crean dos veces lo mismo.
 */
export const ensureRoomType = async (
  tx: Transaction,
  client: ChannelClient,
  hotelId: string,
  roomTypeId: string,
) => {
  const [hotel] = await tx.select().from(hotels).where(eq(hotels.id, hotelId)).for("no key update");
  if (!hotel?.channexPropertyId) return null;
  const [type] = await tx
    .select({ name: roomTypes.name, capacity: roomTypes.maxOccupancy })
    .from(roomTypes)
    .where(and(eq(roomTypes.hotelId, hotelId), eq(roomTypes.id, roomTypeId)));
  if (!type) return null;
  const [count] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(rooms)
    .where(and(eq(rooms.roomTypeId, roomTypeId), eq(rooms.active, true)));
  const plans = await tx
    .select({ id: ratePlans.id, name: ratePlans.name })
    .from(ratePlans)
    .where(and(eq(ratePlans.hotelId, hotelId), eq(ratePlans.active, true)))
    .orderBy(asc(ratePlans.name));

  const propertyId = hotel.channexPropertyId;
  const map: ChannelRooms = structuredClone(hotel.channelRooms);
  const wanted = { title: type.name, rooms: count?.total ?? 0, occupancy: type.capacity };
  // Lo que se llegue a crear se apunta aunque falle lo siguiente: repetirlo daría error.
  let failure: unknown;
  try {
    let entry = map[roomTypeId];
    if (!entry) {
      const id = await client.createRoomType(propertyId, wanted);
      entry = { id, rooms: wanted.rooms, rates: {} };
      map[roomTypeId] = entry;
    } else if (entry.rooms !== wanted.rooms) {
      await client.updateRoomType(propertyId, entry.id, wanted);
      entry.rooms = wanted.rooms;
    }
    for (const plan of plans) {
      entry.rates[plan.id] ??= await client.createRatePlan(propertyId, entry.id, {
        // Channex pide nombres únicos en la propiedad.
        title: `${plan.name} · ${type.name}`,
        currency: "EUR",
        occupancy: type.capacity,
      });
    }
  } catch (error) {
    failure = error;
  }
  await tx.update(hotels).set({ channelRooms: map }).where(eq(hotels.id, hotelId));
  const entry = map[roomTypeId];
  if (failure || !entry) return { failure };
  return { propertyId, ...entry, suspended: hotel.suspendedAt !== null };
};
