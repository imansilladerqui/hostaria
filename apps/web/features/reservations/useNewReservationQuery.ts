import {
  addDays,
  type CreateReservationInput,
  type DailyRate,
  dailyRateSchema,
  type RatePlan,
  type Room,
  type RoomType,
  ratePlanSchema,
  reservationDetailSchema,
  roomSchema,
  roomTypeSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { planningKeys } from "@/features/planning/usePlanningQuery";
import { api } from "@/lib/api";
import { money } from "@/lib/form";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · catálogo del hotel y alta de la reserva. El catálogo cambia poco (ver `POLICY`). */

const roomTypesQuery = defineQuery({
  key: () => ["room-types"],
  fetch: () => api("/room-types", { schema: z.array(roomTypeSchema) }),
});

const ratePlansQuery = defineQuery({
  key: () => ["rate-plans"],
  fetch: () => api("/rate-plans", { schema: z.array(ratePlanSchema) }),
});

const roomsQuery = defineQuery({
  key: () => ["rooms"],
  fetch: () => api("/rooms", { schema: z.array(roomSchema) }),
});

export const useRoomTypesQuery = <T = RoomType[]>(options?: QueryOptions<RoomType[], T>) =>
  useApiQuery(roomTypesQuery, undefined, options);

export const useRatePlansQuery = <T = RatePlan[]>(options?: QueryOptions<RatePlan[], T>) =>
  useApiQuery(ratePlansQuery, undefined, options);

export const useRoomsQuery = <T = Room[]>(options?: QueryOptions<Room[], T>) =>
  useApiQuery(roomsQuery, undefined, options);

/** Una estancia: la noche de salida no se cobra, así que se piden las noches de `checkIn` a la víspera. */
type Stay = { checkIn: string; checkOut: string };

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const isStay = ({ checkIn, checkOut }: Stay) =>
  isoDate.test(checkIn) && isoDate.test(checkOut) && checkOut > checkIn;
// Sin estancia válida no se calcula la víspera: addDays con una fecha vacía rompería.
const lastNight = (stay: Stay) => (isStay(stay) ? addDays(stay.checkOut, -1) : "");

const stayRatesQuery = defineQuery({
  key: (stay: Stay) => ["rates", stay.checkIn, lastNight(stay)],
  fetch: (stay) =>
    api(`/rates?from=${stay.checkIn}&to=${lastNight(stay)}`, {
      schema: z.array(dailyRateSchema),
    }),
  ready: isStay,
  keepPrevious: true,
});

/** Precios de las noches de la estancia. */
export const useStayRatesQuery = <T = DailyRate[]>(
  checkIn: string,
  checkOut: string,
  options?: QueryOptions<DailyRate[], T>,
) => useApiQuery(stayRatesQuery, { checkIn, checkOut }, options);

export const useCreateReservation = () => {
  const queryClient = useQueryClient();
  const { t, intl } = useTranslation();
  return useMutation({
    meta: {
      action: "reservation_created",
      success: (data) => {
        const saved = reservationDetailSchema.parse(data);
        return t("newRes.created", {
          code: saved.code,
          guest: saved.guestName,
          checkIn: saved.checkIn,
          checkOut: saved.checkOut,
          count: saved.nights,
          total: money(saved.totalCents, "EUR", intl),
        });
      },
    },
    mutationFn: (input: CreateReservationInput) =>
      api("/reservations", { method: "POST", body: input, schema: reservationDetailSchema }),
    // La nueva barra y los «libres» los calcula el servidor: se vuelve a pedir el planning.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: planningKeys.all }),
        // La ficha y la lista de reservas también enseñan fechas y precio.
        queryClient.invalidateQueries({ queryKey: ["reservations"] }),
      ]),
  });
};
