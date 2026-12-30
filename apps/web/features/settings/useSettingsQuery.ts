import { type Hotel, hotelSchema, roomSchema, roomTypeSchema } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { defineCatalog } from "@/lib/crud";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · catálogo físico del hotel. Cambiarlo cambia lo que se pinta en el planning. */

export const roomTypesCrud = defineCatalog({
  key: "room-types",
  schema: roomTypeSchema,
  alsoInvalidate: ["planning"],
  messages: {
    created: (type, t) =>
      t("settings.roomType.created", { code: type.code, name: type.name, max: type.maxOccupancy }),
    updated: (type, t) =>
      t(type.active ? "settings.roomType.updated" : "settings.roomType.updatedInactive", {
        code: type.code,
      }),
    removed: (t) => t("settings.roomType.removed"),
  },
});

export const roomsCrud = defineCatalog({
  key: "rooms",
  schema: roomSchema,
  alsoInvalidate: ["planning"],
  messages: {
    created: (room, t) => t("settings.room.created", { number: room.number }),
    updated: (room, t) =>
      t(room.active ? "settings.room.updated" : "settings.room.updatedInactive", {
        number: room.number,
      }),
    removed: (t) => t("settings.room.removed"),
  },
});

export const useUpdateHotel = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "settings_saved",
      success: (data) => t("settings.hotel.saved", { name: (data as Hotel).name }),
    },
    mutationFn: (input: unknown) =>
      api("/hotel", { method: "PATCH", body: input, schema: hotelSchema }),
    onSuccess: (hotel) => {
      client.setQueryData(["hotel"], hotel);
      // El nombre también sale en la barra lateral, que lo lee de /auth/me.
      return client.invalidateQueries({ queryKey: ["me"] });
    },
  });
};
