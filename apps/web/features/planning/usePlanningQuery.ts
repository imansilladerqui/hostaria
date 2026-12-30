import {
  type Hotel,
  hotelSchema,
  type MoveReservationInput,
  type Planning,
  planningSchema,
  reservationDetailSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { money } from "@/lib/form";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";
import { applyMove } from "./planningReservation";

/**
 * Capa 1 · solo hablar con la API: qué se pide, con qué clave se cachea y cómo se
 * invalida. Ninguna decisión de pantalla vive aquí.
 */
export const planningKeys = {
  all: ["planning"] as const,
  range: (from: string, to: string) => ["planning", from, to] as const,
};

/** Un rango de fechas: `from` y `to` incluidos. */
export type DateRange = { from: string; to: string };

const hotelQuery = defineQuery({
  key: () => ["hotel"],
  fetch: () => api("/hotel", { schema: hotelSchema }),
});

const planningQuery = defineQuery({
  key: ({ from, to }: DateRange) => planningKeys.range(from, to),
  fetch: ({ from, to }) => api(`/planning?from=${from}&to=${to}`, { schema: planningSchema }),
  // Al cambiar de semana se sigue viendo la anterior hasta que llega la nueva.
  keepPrevious: true,
});

export const useHotelQuery = <T = Hotel>(options?: QueryOptions<Hotel, T>) =>
  useApiQuery(hotelQuery, undefined, options);

export const usePlanningQuery = <T = Planning>(
  from: string,
  to: string,
  options?: QueryOptions<Planning, T>,
) => useApiQuery(planningQuery, { from, to }, options);

type MoveVariables = { id: string; move: MoveReservationInput; from: string; to: string };

/**
 * Mover con actualización optimista: la barra se queda donde la sueltas al instante.
 * Si la API dice que no (409, sin sitio), se devuelve a su sitio y se explica por qué.
 */
export const useMoveReservation = () => {
  const queryClient = useQueryClient();
  const { t, intl } = useTranslation();
  return useMutation({
    meta: {
      action: "reservation_moved",
      success: (data) => {
        const saved = reservationDetailSchema.parse(data);
        return t("planning.moved", {
          code: saved.code,
          checkIn: saved.checkIn,
          checkOut: saved.checkOut,
          count: saved.nights,
          total: money(saved.totalCents, "EUR", intl),
        });
      },
    },
    mutationFn: ({ id, move }: MoveVariables) =>
      api(`/reservations/${id}/move`, {
        method: "POST",
        body: move,
        schema: reservationDetailSchema,
      }),
    onMutate: async ({ id, move, from, to }) => {
      const key = planningKeys.range(from, to);
      // Que una petición en vuelo no pise lo que vamos a pintar.
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Planning>(key);
      queryClient.setQueryData<Planning>(
        key,
        (current) =>
          current && {
            ...current,
            reservations: current.reservations.map((reservation) =>
              reservation.id === id ? applyMove(reservation, move) : reservation,
            ),
          },
      );
      return { previous, key };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
    },
    // Pase lo que pase, se vuelve a pedir: los "libres" por noche los calcula el servidor.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: planningKeys.all }),
        // La ficha y la lista de reservas también enseñan fechas y precio.
        queryClient.invalidateQueries({ queryKey: ["reservations"] }),
      ]),
  });
};
