import {
  createBookingSchema,
  type Offer,
  type StaySearch,
  staySearchSchema,
} from "@hostaria/shared";
import { useEffect, useState } from "react";
import { money } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  useBookingStatusQuery,
  useBookStay,
  useOffersQuery,
  usePublicHotelQuery,
} from "./useBookingQuery";

const emptyStay = { checkIn: "", checkOut: "", adults: "2", children: "0" };
const emptyGuest = { guestName: "", guestEmail: "", guestPhone: "" };

/** Capa 2 · el huésped busca, elige y paga. */
export const useBooking = (slug: string) => {
  const { t, intl } = useTranslation();
  const [token, setToken] = useState("");
  // Al volver de pagar, la dirección trae el secreto de la reserva tras la «#».
  useEffect(() => {
    const [kind, value] = window.location.hash.slice(1).split(".");
    if (kind === "pago" && value) setToken(value);
  }, []);
  const hotel = usePublicHotelQuery(slug);
  const status = useBookingStatusQuery(token);
  const [fields, setFields] = useState(emptyStay);
  const [stay, setStay] = useState<StaySearch | null>(null);
  const [badDates, setBadDates] = useState(false);
  const [chosen, setChosen] = useState<Offer | null>(null);
  const [guest, setGuest] = useState(emptyGuest);
  const [badGuest, setBadGuest] = useState<string[]>([]);
  const offers = useOffersQuery(slug, stay);
  const book = useBookStay(slug);

  const currency = hotel.data?.currency ?? "EUR";
  const price = (cents: number) => money(cents, currency, intl);
  const day = new Intl.DateTimeFormat(intl, { dateStyle: "long", timeZone: "UTC" });
  const date = (value: string) => day.format(new Date(value));
  const cancellation = (offer: Offer) =>
    offer.freeCancellationDays === null
      ? t("booking.noRefund")
      : t("booking.freeCancellation", { days: offer.freeCancellationDays });

  return {
    loading: hotel.isPending,
    missing: hotel.isError,
    hotel: hotel.data,
    paid: token
      ? {
          loading: status.isPending,
          status: status.data?.status,
          code: status.data?.code,
          summary: status.data
            ? `${date(status.data.checkIn)} – ${date(status.data.checkOut)} · ${price(status.data.totalCents)}`
            : "",
          checkinHref: `/checkin#${token}`,
        }
      : null,
    search: {
      values: fields,
      invalid: badDates,
      set: (name: keyof typeof emptyStay, value: string) =>
        setFields((current) => ({ ...current, [name]: value })),
      submit: () => {
        const parsed = staySearchSchema.safeParse(fields);
        const ok = parsed.success && parsed.data.checkOut > parsed.data.checkIn;
        setBadDates(!ok);
        setChosen(null);
        setStay(ok ? parsed.data : null);
      },
    },
    offers: {
      loading: stay !== null && offers.isPending,
      error: offers.isError ? offers.error.message : null,
      rows:
        stay && offers.data
          ? offers.data.map((offer) => ({
              key: `${offer.roomTypeId}-${offer.ratePlanId}`,
              name: offer.roomType,
              description: offer.description,
              plan: offer.ratePlan,
              price: price(offer.totalCents),
              cancellation: cancellation(offer),
              chosen: chosen === offer,
              choose: () => setChosen(offer),
            }))
          : null,
    },
    form: chosen && {
      values: guest,
      invalid: badGuest,
      set: (name: keyof typeof emptyGuest, value: string) =>
        setGuest((current) => ({ ...current, [name]: value })),
      total: price(chosen.totalCents),
      pending: book.isPending || book.isSuccess,
      error: book.isError ? book.error.message : null,
      submit: () => {
        const parsed = createBookingSchema.safeParse({
          ...stay,
          ...guest,
          roomTypeId: chosen.roomTypeId,
          ratePlanId: chosen.ratePlanId,
        });
        setBadGuest(
          parsed.success ? [] : parsed.error.issues.map((issue) => String(issue.path[0])),
        );
        if (parsed.success) book.mutate(parsed.data);
      },
    },
  };
};
export type BookingState = ReturnType<typeof useBooking>;
