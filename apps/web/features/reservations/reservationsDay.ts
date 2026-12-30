import { addDays, type IsoDate, type Reservation } from "@hostaria/shared";

/**
 * Reservas vistas como las ve recepción: quién llega, quién está y quién se va. Funciones puras
 * (sin React ni red), para probarlas con datos inventados.
 */

/** Cuántos días se ven en «Próximos días», sin contar hoy. */
export const UPCOMING_DAYS = 6;

const live = (reservation: Reservation) => reservation.status !== "cancelled";

type Lanes = { arrivals: Reservation[]; staying: Reservation[]; departures: Reservation[] };

/**
 * Los tres carriles de hoy:
 * - Llegan: entran hoy.
 * - Alojados: llegaron antes y siguen esta noche.
 * - Salen: su última noche fue ayer.
 */
export const todayLanes = (reservations: Reservation[], today: IsoDate): Lanes => {
  const active = reservations.filter(live);
  const byArrival = (a: Reservation, b: Reservation) =>
    a.checkIn.localeCompare(b.checkIn) || a.guestName.localeCompare(b.guestName, "es");
  return {
    arrivals: active
      .filter((reservation) => reservation.checkIn === today)
      .sort((a, b) => Number(a.roomId !== null) - Number(b.roomId !== null) || byArrival(a, b)),
    staying: active
      .filter(
        (reservation) =>
          reservation.checkIn < today &&
          reservation.checkOut > today &&
          reservation.status !== "checked_out",
      )
      .sort((a, b) => a.checkOut.localeCompare(b.checkOut) || byArrival(a, b)),
    departures: active.filter((reservation) => reservation.checkOut === today).sort(byArrival),
  };
};

type DayMovement = { kind: "arrive" | "leave"; reservation: Reservation };
type UpcomingDay = {
  date: IsoDate;
  arrivals: number;
  departures: number;
  movements: DayMovement[];
};

/** Los próximos días, uno a uno: primero las llegadas (sin habitación delante) y luego las salidas. */
export const upcomingDays = (
  reservations: Reservation[],
  today: IsoDate,
  days = UPCOMING_DAYS,
): UpcomingDay[] => {
  const active = reservations.filter(live);
  return Array.from({ length: days }, (_, index) => addDays(today, index + 1)).map((date) => {
    const arrivals = active
      .filter((reservation) => reservation.checkIn === date)
      .sort((a, b) => Number(a.roomId !== null) - Number(b.roomId !== null));
    const departures = active.filter((reservation) => reservation.checkOut === date);
    return {
      date,
      arrivals: arrivals.length,
      departures: departures.length,
      movements: [
        ...arrivals.map((reservation) => ({ kind: "arrive" as const, reservation })),
        ...departures.map((reservation) => ({ kind: "leave" as const, reservation })),
      ],
    };
  });
};
