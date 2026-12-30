import type { MoveReservationInput, Planning } from "@hostaria/shared";
import type { Translate, TranslationKey } from "@/lib/i18n";

/** Una reserva tal como la devuelve `GET /planning`, y las reglas puras que la acompañan. */
export type PlanningReservation = Planning["reservations"][number];

/** Alojado y confirmado se pueden mover; salido o cancelado ya es historia. */
export const isMovable = (reservation: PlanningReservation) =>
  reservation.status === "confirmed" || reservation.status === "checked_in";

const SOURCE_KEYS: Record<PlanningReservation["source"], TranslationKey> = {
  direct: "source.direct",
  booking: "source.booking",
  expedia: "source.expedia",
  airbnb: "source.airbnb",
  other: "source.other",
  web: "source.web",
  ai: "source.ai",
};

/** El canal de la reserva, en el idioma de `t`. */
export const sourceLabel = (source: PlanningReservation["source"], t: Translate) =>
  t(SOURCE_KEYS[source]);

/** Aplica un movimiento a la reserva para pintarlo antes de que conteste la API (actualización optimista). */
export const applyMove = (
  reservation: PlanningReservation,
  move: MoveReservationInput,
): PlanningReservation => ({
  ...reservation,
  ...(move.checkIn && move.checkOut ? { checkIn: move.checkIn, checkOut: move.checkOut } : {}),
  ...(move.roomTypeId ? { roomTypeId: move.roomTypeId, roomId: move.roomId ?? null } : {}),
  ...(move.roomId !== undefined ? { roomId: move.roomId } : {}),
});
