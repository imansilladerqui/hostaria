import { z } from "zod";
import { atLeastOneField } from "./validation.js";

/** Código corto que el hotel ya usa en su día a día: DBL, TWN, SUI. */
const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, "De 2 a 10 letras o números, sin espacios");

const occupancySchema = z.number().int().min(1).max(12);

export const roomTypeSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  baseOccupancy: z.number().int(),
  maxOccupancy: z.number().int(),
  sortOrder: z.number().int(),
  active: z.boolean(),
});
export type RoomType = z.infer<typeof roomTypeSchema>;

const roomTypeFields = z.object({
  code: codeSchema,
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000),
  baseOccupancy: occupancySchema,
  maxOccupancy: occupancySchema,
  sortOrder: z.number().int().min(0).max(999),
  active: z.boolean(),
});

const occupancyIsConsistent = (value: { baseOccupancy?: number; maxOccupancy?: number }) =>
  value.baseOccupancy === undefined ||
  value.maxOccupancy === undefined ||
  value.maxOccupancy >= value.baseOccupancy;

const occupancyError = {
  message: "La ocupación máxima no puede ser menor que la base",
  path: ["maxOccupancy"],
  params: { code: "occupancyInvalid" },
};

/**
 * Los valores por defecto solo existen al crear. En un PATCH, `.partial()` conservaría los
 * `.default()` y rellenaría los campos no enviados: renombrar un tipo lo reactivaría y le
 * borraría la descripción. Por eso los campos base no tienen defaults y se añaden aquí.
 */
export const createRoomTypeSchema = roomTypeFields
  .extend({
    description: roomTypeFields.shape.description.default(""),
    sortOrder: roomTypeFields.shape.sortOrder.default(0),
    active: roomTypeFields.shape.active.default(true),
  })
  .refine(occupancyIsConsistent, occupancyError);
export type CreateRoomTypeInput = z.infer<typeof createRoomTypeSchema>;

export const updateRoomTypeSchema = roomTypeFields
  .partial()
  .refine(occupancyIsConsistent, occupancyError)
  .refine((value) => Object.keys(value).length > 0, atLeastOneField);
export type UpdateRoomTypeInput = z.infer<typeof updateRoomTypeSchema>;

export const roomSchema = z.object({
  id: z.uuid(),
  roomTypeId: z.uuid(),
  number: z.string(),
  floor: z.number().int().nullable(),
  active: z.boolean(),
});
export type Room = z.infer<typeof roomSchema>;

const roomFields = z.object({
  roomTypeId: z.uuid(),
  number: z.string().trim().min(1).max(10),
  floor: z.number().int().min(-5).max(200).nullable(),
  active: z.boolean(),
});

/** Defaults solo al crear: ver createRoomTypeSchema. */
export const createRoomSchema = roomFields.extend({
  floor: roomFields.shape.floor.default(null),
  active: roomFields.shape.active.default(true),
});
export type CreateRoomInput = z.infer<typeof createRoomSchema>;

export const updateRoomSchema = roomFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, atLeastOneField);
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
