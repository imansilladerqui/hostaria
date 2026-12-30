import { type MyHotel, meSchema, myHotelSchema, type NewHotelInput } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ROLE_KEYS } from "@/features/session/roles";
import { announceHotelChange } from "@/features/session/sessionSync";
import { api } from "@/lib/api";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · los hoteles de quien tiene sesión, y cambiar entre ellos. */

const myHotelsQuery = defineQuery({
  key: () => ["my-hotels"],
  fetch: () => api("/my-hotels", { schema: z.array(myHotelSchema) }),
});

export const useMyHotelsQuery = <T = MyHotel[]>(options?: QueryOptions<MyHotel[], T>) =>
  useApiQuery(myHotelsQuery, undefined, options);

/**
 * Otro hotel con la misma cuenta y la misma IA. La API ya deja la sesión en el hotel nuevo:
 * como al cambiar de hotel, todo lo cacheado era del anterior.
 */
export const useCreateHotel = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "hotel_created",
      success: (data) => t("myHotels.created", { hotel: meSchema.parse(data).hotel?.name ?? "" }),
    },
    mutationFn: (input: NewHotelInput) =>
      api("/my-hotels", { method: "POST", body: input, schema: meSchema }),
    onSuccess: (me) => {
      client.removeQueries();
      client.setQueryData(["me"], me);
      announceHotelChange();
    },
  });
};

export const useSwitchHotel = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "hotel_switched",
      success: (data) => {
        const me = meSchema.parse(data);
        return t("myHotels.switched", {
          hotel: me.hotel?.name ?? "",
          role: me.role ? t(ROLE_KEYS[me.role]).toLowerCase() : "",
        });
      },
    },
    mutationFn: (hotelId: string) =>
      api("/my-hotels/current", { method: "POST", body: { hotelId }, schema: meSchema }),
    onSuccess: (me) => {
      // Todo lo cacheado era del hotel anterior: fuera. La sesión nueva ya la tenemos.
      client.removeQueries();
      client.setQueryData(["me"], me);
      announceHotelChange();
    },
  });
};
