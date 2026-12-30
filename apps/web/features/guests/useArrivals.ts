import { addDays, type Reservation, todayIn } from "@hostaria/shared";
import { useHotelQuery } from "@/features/planning/usePlanningQuery";
import { useReservationsQuery } from "@/features/reservations/useReservationQuery";

const byCode = (a: Reservation, b: Reservation) => a.code.localeCompare(b.code);

/**
 * Capa 2 · el mostrador de hoy: quién llega y quién se va. Pide desde ayer para que también salgan quienes se van hoy (ya no duermen).
 */
export const useArrivals = () => {
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const query = useReservationsQuery(addDays(today, -1), today);
  const live = (query.data ?? []).filter((r) => r.status !== "cancelled");

  return {
    loading: query.isPending,
    arrivals: live.filter((r) => r.checkIn === today).sort(byCode),
    departures: live.filter((r) => r.checkOut === today).sort(byCode),
  };
};
