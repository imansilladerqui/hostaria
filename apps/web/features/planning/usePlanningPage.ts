import { addDays, todayIn } from "@hostaria/shared";
import { useState } from "react";
import {
  type NewReservationStart,
  useNewReservation,
} from "@/features/reservations/useNewReservation";
import { useSession } from "@/features/session/useSession";
import { useHotelQuery } from "./usePlanningQuery";

/**
 * Capa 2 · lo que es de la página y no del edificio: el formulario de nueva reserva, que se
 * abre con el botón de la cabecera o desde una habitación libre.
 */
export const usePlanningPage = () => {
  const session = useSession();
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");

  const [newStart, setNewStart] = useState<NewReservationStart | null>(null);
  const newReservation = useNewReservation({
    start: newStart,
    onCreated: () => setNewStart(null),
  });

  return {
    canEdit: session.canEditReservations,
    newReservation,
    /** Botón «Nueva reserva»: hoy, una noche. */
    openNewReservation: () => setNewStart({ checkIn: today, checkOut: addDays(today, 1) }),
    openNewReservationWith: (start: NewReservationStart) => setNewStart(start),
    closeNewReservation: () => setNewStart(null),
  };
};
