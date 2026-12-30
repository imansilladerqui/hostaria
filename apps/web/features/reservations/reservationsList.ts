import type { Reservation, ReservationStatus } from "@hostaria/shared";
import type { TranslationKey } from "@/lib/i18n";

/** Filtros de la lista de reservas: puros, para probarlos sin pantalla. */

export type StatusFilter = "open" | "all" | ReservationStatus;

export const STATUS_FILTERS: { value: StatusFilter; label: TranslationKey }[] = [
  { value: "open", label: "reservations.filter.open" },
  { value: "all", label: "reservations.filter.all" },
  { value: "confirmed", label: "reservations.filter.confirmed" },
  { value: "checked_in", label: "reservations.filter.checked_in" },
  { value: "checked_out", label: "reservations.filter.checked_out" },
  { value: "cancelled", label: "reservations.filter.cancelled" },
];

/** Sin tildes ni mayúsculas: «gomez» encuentra a «Gómez». */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export const filterReservations = (
  reservations: Reservation[],
  search: string,
  status: StatusFilter,
) => {
  const needle = fold(search.trim());
  return reservations.filter((reservation) => {
    if (
      status === "open" &&
      reservation.status !== "confirmed" &&
      reservation.status !== "checked_in"
    )
      return false;
    if (status !== "open" && status !== "all" && reservation.status !== status) return false;
    if (!needle) return true;
    return [
      reservation.code,
      reservation.guestName,
      reservation.guestEmail ?? "",
      reservation.externalRef ?? "",
    ].some((field) => fold(field).includes(needle));
  });
};
