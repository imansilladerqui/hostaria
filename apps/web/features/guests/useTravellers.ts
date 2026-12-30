import { guestFullName } from "@hostaria/shared";
import { useTranslation } from "@/lib/useTranslation";
import { documentLabel } from "./documentLabel";
import { useReservationGuestsQuery } from "./useGuestsQuery";

/** Capa 2 · quiénes se alojan en una reserva. */
export const useTravellers = (reservationId: string) => {
  const { t } = useTranslation();
  const data = useReservationGuestsQuery(reservationId).data;
  return {
    guests: (data?.guests ?? []).map((guest) => ({
      id: guest.id,
      name: guestFullName(guest),
      isHolder: guest.isHolder,
      document: documentLabel(guest, t),
    })),
  };
};
