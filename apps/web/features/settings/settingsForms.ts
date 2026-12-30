import {
  createRoomSchema,
  createRoomTypeSchema,
  type Hotel,
  type Room,
  type RoomType,
  updateHotelSchema,
} from "@hostaria/shared";
import { parseForm } from "@/lib/form";
import type { Translate } from "@/lib/i18n";

/**
 * Funciones puras de los formularios de Ajustes: de la fila de la API a los valores del
 * formulario (todo texto, para poder escribir y borrar libremente) y de vuelta al cuerpo
 * de la petición, validado con el mismo esquema que aplica la API.
 */

const toInt = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));

// ── Tipos de habitación ───────────────────────────────────────────────────────────
type RoomTypeValues = {
  code: string;
  name: string;
  description: string;
  baseOccupancy: string;
  maxOccupancy: string;
  sortOrder: string;
  active: boolean;
};
type RoomTypeField = keyof RoomTypeValues;

export const roomTypeValues = (type: RoomType | null, nextSortOrder = 0): RoomTypeValues => ({
  code: type?.code ?? "",
  name: type?.name ?? "",
  description: type?.description ?? "",
  baseOccupancy: String(type?.baseOccupancy ?? 2),
  maxOccupancy: String(type?.maxOccupancy ?? 2),
  sortOrder: String(type?.sortOrder ?? nextSortOrder),
  active: type?.active ?? true,
});

export const parseRoomType = (values: RoomTypeValues, t: Translate) =>
  parseForm<typeof createRoomTypeSchema, RoomTypeField>(
    createRoomTypeSchema,
    {
      ...values,
      baseOccupancy: toInt(values.baseOccupancy),
      maxOccupancy: toInt(values.maxOccupancy),
      sortOrder: toInt(values.sortOrder),
    },
    {
      code: t("settings.form.typeCode"),
      name: t("settings.form.typeName"),
      description: t("settings.form.typeDescription"),
      baseOccupancy: t("settings.form.occupancy"),
      maxOccupancy: t("settings.form.occupancy"),
      sortOrder: t("settings.form.sortOrder"),
    },
    t,
  );

// ── Habitaciones ──────────────────────────────────────────────────────────────────
type RoomValues = { number: string; roomTypeId: string; floor: string; active: boolean };
type RoomField = keyof RoomValues;

export const roomValues = (room: Room | null, defaultTypeId = ""): RoomValues => ({
  number: room?.number ?? "",
  roomTypeId: room?.roomTypeId ?? defaultTypeId,
  floor: room?.floor === null || room?.floor === undefined ? "" : String(room.floor),
  active: room?.active ?? true,
});

export const parseRoom = (values: RoomValues, t: Translate) =>
  parseForm<typeof createRoomSchema, RoomField>(
    createRoomSchema,
    { ...values, floor: values.floor.trim() === "" ? null : toInt(values.floor) },
    {
      number: t("settings.form.roomNumber"),
      roomTypeId: t("settings.form.roomType"),
      floor: t("settings.form.floor"),
    },
    t,
  );

/** "101" < "102" < "1001" y "A2" < "A10": como lo leería una persona. */
export const byRoomNumber = (a: Room, b: Room) =>
  a.number.localeCompare(b.number, "es", { numeric: true });

// ── Hotel ─────────────────────────────────────────────────────────────────────────
export type HotelValues = { name: string; legalName: string; taxId: string; address: string };
type HotelField = keyof HotelValues;

export const hotelValues = (hotel: Hotel | undefined): HotelValues => ({
  name: hotel?.name ?? "",
  legalName: hotel?.legalName ?? "",
  taxId: hotel?.taxId ?? "",
  address: hotel?.address ?? "",
});

/** Solo se envía lo que cambió: un PATCH dice qué cambia, no reescribe la ficha entera. */
export const hotelChanges = (
  hotel: Hotel | undefined,
  values: HotelValues,
): Partial<HotelValues> => {
  if (!hotel) return {};
  const changes: Partial<HotelValues> = {};
  for (const field of ["name", "legalName", "taxId", "address"] as const) {
    if (values[field].trim() !== hotel[field]) changes[field] = values[field];
  }
  return changes;
};

export const parseHotel = (changes: Partial<HotelValues>, t: Translate) =>
  parseForm<typeof updateHotelSchema, HotelField>(
    updateHotelSchema,
    changes,
    {
      name: t("settings.form.hotelName"),
      legalName: t("settings.form.legalName"),
      taxId: t("settings.form.taxId"),
      address: t("settings.form.address"),
    },
    t,
  );
