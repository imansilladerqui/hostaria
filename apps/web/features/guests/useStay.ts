import { checkInProblem, type Reservation, todayIn } from "@hostaria/shared";
import { useState } from "react";
import { useHotelQuery } from "@/features/planning/usePlanningQuery";
import { useSession } from "@/features/session/useSession";
import type { FieldErrors } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  emptyTraveller,
  fromGuest,
  isRequiredAtCheckIn,
  parseTravellers,
  type TravellerField,
  type TravellerValues,
} from "./travellerForm";
import {
  useCheckIn,
  useCheckOut,
  useCopyCheckinLink,
  useReservationGuestsQuery,
} from "./useGuestsQuery";

/**
 * Capa 2 · llegada y salida de una reserva. Decide qué botón se enseña (y por qué no otro)
 * y lleva el formulario de viajeros: uno por persona, el primero es el titular.
 */
export const useStay = (reservation: Reservation) => {
  const session = useSession();
  const hotel = useHotelQuery();
  const { t } = useTranslation();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const checkIn = useCheckIn(reservation.id);
  const checkOut = useCheckOut(reservation.id);
  const link = useCopyCheckinLink(reservation.id);
  // Lo que el huésped envió desde casa: rellena el formulario y recepción solo comprueba.
  const online = useReservationGuestsQuery(reservation.id, {
    enabled: reservation.onlineCheckinAt !== null && reservation.status === "confirmed",
  }).data?.online;

  const [travellers, setTravellers] = useState<TravellerValues[] | null>(null);
  const [errors, setErrors] = useState<FieldErrors<TravellerField>[]>([]);
  const [confirmOut, setConfirmOut] = useState(false);

  const total = reservation.adults + reservation.children;
  const problem = checkInProblem(reservation, today);
  const canAct = session.canEditReservations;
  const early = reservation.status === "checked_in" && today < reservation.checkOut;

  return {
    today,
    canCheckIn: canAct && reservation.status === "confirmed",
    /** Por qué no se puede todavía (sin habitación, aún no llega): se enseña junto al botón. */
    checkInBlocker:
      problem && problem.code !== "notConfirmed" ? t(`checkIn.blocker.${problem.code}`) : null,
    onlineReceived: reservation.onlineCheckinAt !== null,
    link: { copy: () => link.mutate(), pending: link.isPending },
    canCheckOut: canAct && reservation.status === "checked_in",

    form: {
      open: travellers !== null,
      travellers: travellers ?? [],
      errors,
      saving: checkIn.isPending,
      start: () => {
        setErrors([]);
        setTravellers(
          Array.from({ length: total }, (_, index) =>
            online?.[index]
              ? fromGuest(online[index])
              : index === 0
                ? emptyTraveller({
                    name: reservation.guestName,
                    email: reservation.guestEmail,
                    phone: reservation.guestPhone,
                  })
                : emptyTraveller(),
          ),
        );
      },
      close: () => setTravellers(null),
      isRequired: (traveller: TravellerValues, field: TravellerField) =>
        isRequiredAtCheckIn(traveller, field, today),
      set: (index: number, field: TravellerField, value: string) =>
        setTravellers((current) =>
          (current ?? []).map((item, position) =>
            position === index ? { ...item, [field]: value } : item,
          ),
        ),
      submit: () => {
        if (!travellers) return;
        const parsed = parseTravellers(travellers, reservation, today, t);
        if (!parsed.ok) return setErrors(parsed.errors);
        checkIn.mutate({ guests: parsed.guests }, { onSuccess: () => setTravellers(null) });
      },
    },

    checkOut: {
      open: confirmOut,
      /** Si se va antes, se avisa: las noches que no duerme se liberan y no se cobran. */
      early,
      pending: checkOut.isPending,
      ask: () => setConfirmOut(true),
      close: () => setConfirmOut(false),
      confirm: () => checkOut.mutate(undefined, { onSuccess: () => setConfirmOut(false) }),
    },
  };
};

export type StayState = ReturnType<typeof useStay>;
