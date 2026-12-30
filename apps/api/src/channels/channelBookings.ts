import { type ChannelBooking, type ChannelOta, channelBookingSchema } from "@hostaria/shared";
import type { ChannelRevision } from "./channelClient.js";

/** El nombre del portal según Channex → el nuestro. */
export const otaFrom = (name: string): ChannelOta => {
  const key = name.toLowerCase();
  if (key.startsWith("booking")) return "booking";
  if (key.startsWith("expedia")) return "expedia";
  if (key.startsWith("airbnb")) return "airbnb";
  return "other";
};

/**
 * Una revisión de Channex → nuestras reservas, una por habitación. Null si alguna habitación
 * o tarifa no se reconoce o los datos no valen: entonces no se confirma.
 */
export const toBookings = (
  revision: ChannelRevision,
  propertyId: string,
  types: Map<string, { ours: string; rates: Record<string, string> }>,
): ChannelBooking[] | null => {
  const bookings: ChannelBooking[] = [];
  for (const [index, room] of revision.rooms.entries()) {
    const type = types.get(room.roomTypeId ?? "");
    const ratePlanId = Object.entries(type?.rates ?? {}).find(
      ([, theirs]) => theirs === room.ratePlanId,
    )?.[0];
    const parsed = channelBookingSchema.safeParse({
      // La primera habitación lleva el localizador tal cual; las demás, «#2», «#3»…
      revisionId: index ? `${revision.id}:${index + 1}` : revision.id,
      propertyId,
      ota: otaFrom(revision.otaName),
      otaReservationId: index
        ? `${revision.otaReservationId}#${index + 1}`
        : revision.otaReservationId,
      // Channex no numera las revisiones: el momento en que las recibió las ordena.
      revision: Math.floor(Date.parse(revision.receivedAt) / 1000),
      status: revision.status,
      roomTypeId: type?.ours,
      ratePlanId,
      checkIn: room.checkIn,
      checkOut: room.checkOut,
      adults: room.adults,
      children: room.children,
      guestName: revision.guestName,
      guestEmail: revision.guestEmail,
      totalCents: room.amountCents,
      currency: revision.currency,
    });
    if (!parsed.success) return null;
    bookings.push(parsed.data);
  }
  return bookings;
};
