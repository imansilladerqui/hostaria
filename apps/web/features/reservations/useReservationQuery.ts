import {
  type MoveReservationInput,
  type Reservation,
  type ReservationDetail,
  reservationDetailSchema,
  reservationSchema,
  type UpdateReservationInput,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { type DateRange, planningKeys } from "@/features/planning/usePlanningQuery";
import { api } from "@/lib/api";
import { money } from "@/lib/form";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · una reserva concreta y sus acciones, y la lista por fechas. */

export const reservationKeys = {
  all: ["reservations"] as const,
  detail: (id: string) => ["reservations", "detail", id] as const,
  list: (from: string, to: string) => ["reservations", "list", from, to] as const,
};

const reservationQuery = defineQuery({
  key: (id: string) => reservationKeys.detail(id),
  fetch: (id) => api(`/reservations/${id}`, { schema: reservationDetailSchema }),
});

const reservationsQuery = defineQuery({
  key: ({ from, to }: DateRange) => reservationKeys.list(from, to),
  fetch: ({ from, to }) =>
    api(`/reservations?from=${from}&to=${to}`, { schema: z.array(reservationSchema) }),
  keepPrevious: true,
});

export const useReservationQuery = <T = ReservationDetail>(
  id: string,
  options?: QueryOptions<ReservationDetail, T>,
) => useApiQuery(reservationQuery, id, options);

export const useReservationsQuery = <T = Reservation[]>(
  from: string,
  to: string,
  options?: QueryOptions<Reservation[], T>,
) => useApiQuery(reservationsQuery, { from, to }, options);

/**
 * Después de cualquier acción: la ficha se actualiza con lo que devolvió la API (sin otra
 * petición) y el planning y las listas se marcan como viejas para que se vuelvan a pedir.
 */
const useAfterChange = () => {
  const client = useQueryClient();
  return {
    onSuccess: (saved: ReservationDetail) => {
      client.setQueryData(reservationKeys.detail(saved.id), saved);
      // Otro precio, otras noches o una cancelación cambian lo que se puede facturar.
      return client.invalidateQueries({ queryKey: ["invoices", "reservation", saved.id] });
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: planningKeys.all }),
        client.invalidateQueries({ queryKey: ["reservations", "list"] }),
      ]),
  };
};

export const useUpdateReservation = (id: string) => {
  const after = useAfterChange();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "reservation_updated",
      success: (data) =>
        t("detail.toast.guestSaved", { code: reservationDetailSchema.parse(data).code }),
    },
    mutationFn: (input: UpdateReservationInput) =>
      api(`/reservations/${id}`, { method: "PATCH", body: input, schema: reservationDetailSchema }),
    ...after,
  });
};

export const useMoveReservationFromDetail = (id: string) => {
  const after = useAfterChange();
  const { t, intl } = useTranslation();
  return useMutation({
    meta: {
      action: "reservation_moved",
      success: (data) => {
        const saved = reservationDetailSchema.parse(data);
        return t("detail.toast.changed", {
          code: saved.code,
          checkIn: saved.checkIn,
          checkOut: saved.checkOut,
          count: saved.nights,
          total: money(saved.totalCents, "EUR", intl),
        });
      },
    },
    mutationFn: (input: MoveReservationInput) =>
      api(`/reservations/${id}/move`, {
        method: "POST",
        body: input,
        schema: reservationDetailSchema,
      }),
    ...after,
  });
};

export const useCancelReservation = (id: string) => {
  const after = useAfterChange();
  const { t, intl } = useTranslation();
  return useMutation({
    meta: {
      action: "reservation_cancelled",
      success: (data) => {
        const saved = reservationDetailSchema.parse(data);
        const fee = saved.cancellationFeeCents ?? 0;
        return fee > 0
          ? t("detail.toast.cancelledFee", { code: saved.code, fee: money(fee, "EUR", intl) })
          : t("detail.toast.cancelledFree", { code: saved.code });
      },
    },
    mutationFn: () =>
      api(`/reservations/${id}/cancel`, { method: "POST", schema: reservationDetailSchema }),
    ...after,
  });
};
