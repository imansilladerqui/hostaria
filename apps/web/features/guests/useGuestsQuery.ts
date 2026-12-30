import {
  type CheckInInput,
  checkinTokenSchema,
  type GuestUpdate,
  guestPageSchema,
  guestSchema,
  type ReservationDetail,
  type ReservationGuests,
  reservationDetailSchema,
  reservationGuestsSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { planningKeys } from "@/features/planning/usePlanningQuery";
import { reservationKeys } from "@/features/reservations/useReservationQuery";
import { api } from "@/lib/api";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · huéspedes, viajeros de una reserva y check-in/check-out. */

const guestKeys = {
  page: (params: GuestPageParams) => ["guests", "page", params] as const,
  detail: (id: string) => ["guests", "detail", id] as const,
  ofReservation: (id: string) => ["reservations", "guests", id] as const,
};

const guestQuery = defineQuery({
  key: (id: string) => guestKeys.detail(id),
  fetch: (id) => api(`/guests/${id}`, { schema: guestSchema }),
});

const reservationGuestsQuery = defineQuery({
  key: (id: string) => guestKeys.ofReservation(id),
  fetch: (id) => api(`/reservations/${id}/guests`, { schema: reservationGuestsSchema }),
});

type GuestPageParams = { q: string; page: number; size: number };

/** La lista de Huéspedes, por páginas en el servidor: un hotel guarda años de huéspedes. */
const pageQuery = defineQuery({
  key: (params: GuestPageParams) => guestKeys.page(params),
  fetch: ({ q, page, size }) =>
    api(`/guests/page?q=${encodeURIComponent(q)}&page=${page}&size=${size}`, {
      schema: guestPageSchema,
    }),
  keepPrevious: true,
});

export const useGuestPageQuery = (params: GuestPageParams) => useApiQuery(pageQuery, params);

/** La ficha completa, solo al abrir «Editar»: la lista no trae datos personales. */
export const useGuestQuery = (id: string | null) =>
  useApiQuery(guestQuery, id ?? "", { enabled: id !== null });

/** Guardar la ficha cambia la lista y los viajeros de sus reservas. */
export const useUpdateGuest = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "guest_updated", success: () => t("guests.saved") },
    mutationFn: ({ id, patch }: { id: string; patch: GuestUpdate }) =>
      api(`/guests/${id}`, { method: "PATCH", body: patch, schema: guestSchema }),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["guests"] }),
        client.invalidateQueries({ queryKey: ["reservations", "guests"] }),
      ]),
  });
};

export const useReservationGuestsQuery = <T = ReservationGuests>(
  id: string,
  options?: QueryOptions<ReservationGuests, T>,
) => useApiQuery(reservationGuestsQuery, id, options);

/** Tras un check-in o check-out cambian la ficha, el planning y las listas. */
const useAfterStay = () => {
  const client = useQueryClient();
  return {
    onSuccess: (saved: ReservationDetail) =>
      client.setQueryData(reservationKeys.detail(saved.id), saved),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: planningKeys.all }),
        client.invalidateQueries({ queryKey: ["reservations"] }),
        client.invalidateQueries({ queryKey: ["guests"] }),
      ]),
  };
};

export const useCheckIn = (id: string) => {
  const after = useAfterStay();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "check_in",
      success: (data) =>
        t("checkIn.toast.done", { code: reservationDetailSchema.parse(data).code }),
    },
    mutationFn: (input: CheckInInput) =>
      api(`/reservations/${id}/check-in`, {
        method: "POST",
        body: input,
        schema: reservationDetailSchema,
      }),
    ...after,
  });
};

export const useCheckOut = (id: string) => {
  const after = useAfterStay();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "check_out",
      success: (data) =>
        t("checkOut.toast.done", { code: reservationDetailSchema.parse(data).code }),
    },
    mutationFn: () =>
      api(`/reservations/${id}/check-out`, { method: "POST", schema: reservationDetailSchema }),
    ...after,
  });
};

/** El enlace de check-in online de una reserva, copiado al portapapeles. */
export const useCopyCheckinLink = (id: string) => {
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "checkin_link_copied", success: () => t("checkIn.linkCopied") },
    mutationFn: async () => {
      const { token } = await api(`/reservations/${id}/checkin-link`, {
        method: "POST",
        schema: checkinTokenSchema,
      });
      await navigator.clipboard.writeText(`${window.location.origin}/checkin#${token}`);
    },
  });
};
