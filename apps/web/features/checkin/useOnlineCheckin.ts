import { useEffect, useState } from "react";
import {
  emptyTraveller,
  isRequiredAtCheckIn,
  parseTravellers,
  type TravellerField,
  type TravellerValues,
} from "@/features/guests/travellerForm";
import type { FieldErrors } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { usePublicCheckinQuery, useSendCheckin } from "./useCheckinQuery";

/** Capa 2 · el formulario del huésped: una ficha por persona de la reserva. */
export const useOnlineCheckin = () => {
  const { t, intl } = useTranslation();
  // El secreto va tras la «#»: solo lo conoce el navegador.
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => setToken(window.location.hash.slice(1)), []);
  const query = usePublicCheckinQuery(token ?? "");
  const send = useSendCheckin();
  const [edited, setEdited] = useState<TravellerValues[] | null>(null);
  const [errors, setErrors] = useState<FieldErrors<TravellerField>[]>([]);

  const stay = query.data;
  const travellers =
    edited ??
    Array.from({ length: stay ? stay.adults + stay.children : 0 }, () => emptyTraveller());
  const day = new Intl.DateTimeFormat(intl, { dateStyle: "long", timeZone: "UTC" });
  const format = (date: string) => day.format(new Date(date));

  return {
    loading: token === null || (token !== "" && query.isPending),
    broken: token === "" || query.isError,
    stay: stay && {
      hotel: stay.hotelName,
      dates: t("onlineCheckin.dates", {
        from: format(stay.checkIn),
        to: format(stay.checkOut),
      }),
      submitted: stay.submitted,
    },
    travellers,
    errors,
    sending: send.isPending,
    sent: send.isSuccess,
    failed: send.isError ? send.error.message : null,
    isRequired: (traveller: TravellerValues, field: TravellerField) =>
      !!stay && isRequiredAtCheckIn(traveller, field, stay.today),
    set: (index: number, field: TravellerField, value: string) =>
      setEdited(
        travellers.map((item, position) =>
          position === index ? { ...item, [field]: value } : item,
        ),
      ),
    submit: () => {
      if (!stay || !token) return;
      const parsed = parseTravellers(travellers, stay, stay.today, t);
      if (!parsed.ok) return setErrors(parsed.errors);
      setErrors([]);
      send.mutate({ token, guests: parsed.guests });
    },
  };
};
