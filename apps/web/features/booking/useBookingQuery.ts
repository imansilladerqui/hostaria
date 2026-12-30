import {
  bookingSettingsSchema,
  bookingStatusSchema,
  type CreateBookingInput,
  createdBookingSchema,
  offersSchema,
  paymentOnboardingSchema,
  publicHotelSchema,
  type StaySearch,
  type UpdateBookingSettingsInput,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · la reserva online: la página pública y sus ajustes. */
const hotelQuery = defineQuery({
  key: (slug: string) => ["public-booking", slug],
  fetch: (slug) => api(`/public/hotels/${slug}`, { schema: publicHotelSchema }),
});
const offersQuery = defineQuery({
  key: ({ slug, stay }: { slug: string; stay: StaySearch | null }) => [
    "public-booking",
    slug,
    "offers",
    stay,
  ],
  fetch: ({ slug, stay }) =>
    api(`/public/hotels/${slug}/search`, { method: "POST", body: stay, schema: offersSchema }),
  ready: ({ stay }) => stay !== null,
});
const statusQuery = defineQuery({
  key: (token: string) => ["public-booking", "status", token],
  fetch: (token) =>
    api("/public/bookings/status", {
      method: "POST",
      body: { token },
      schema: bookingStatusSchema,
    }),
  // Mientras el pago no se confirma, se vuelve a preguntar.
  poll: (data) => (data?.status === "pending" ? 3_000 : false),
});
const settingsQuery = defineQuery({
  key: () => ["booking"],
  fetch: () => api("/booking", { schema: bookingSettingsSchema }),
});

export const usePublicHotelQuery = (slug: string) => useApiQuery(hotelQuery, slug);
export const useOffersQuery = (slug: string, stay: StaySearch | null) =>
  useApiQuery(offersQuery, { slug, stay });
export const useBookingStatusQuery = (token: string) =>
  useApiQuery(statusQuery, token, { enabled: token !== "" });
export const useBookingSettingsQuery = (options: { enabled: boolean }) =>
  useApiQuery(settingsQuery, undefined, options);

export const useBookStay = (slug: string) =>
  useMutation({
    mutationFn: (input: CreateBookingInput) =>
      api(`/public/hotels/${slug}/bookings`, {
        method: "POST",
        body: input,
        schema: createdBookingSchema,
      }),
    onSuccess: ({ paymentUrl }) => window.location.assign(paymentUrl),
  });

export const useSaveBookingSettings = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "booking_settings_saved", success: () => t("booking.settings.saved") },
    mutationFn: (input: UpdateBookingSettingsInput) =>
      api("/booking", { method: "PATCH", body: input, schema: bookingSettingsSchema }),
    onSuccess: (settings) => client.setQueryData(["booking"], settings),
  });
};

export const useConnectPayments = () =>
  useMutation({
    mutationFn: () => api("/booking/payments", { method: "POST", schema: paymentOnboardingSchema }),
    onSuccess: ({ url }) => window.location.assign(url),
  });
