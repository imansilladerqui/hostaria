import { z } from "zod";
import { taxIdSchema } from "./taxId.js";
import { atLeastOneField } from "./validation.js";

export const hotelSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  legalName: z.string(),
  taxId: z.string(),
  /** Domicilio fiscal: obligatorio en las facturas completas. */
  address: z.string(),
  timezone: z.string(),
  currency: z.string().length(3),
});
export type Hotel = z.infer<typeof hotelSchema>;

export const updateHotelSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    legalName: z.string().trim().min(2).max(200),
    taxId: taxIdSchema,
    address: z.string().trim().min(5).max(300),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, atLeastOneField);
export type UpdateHotelInput = z.infer<typeof updateHotelSchema>;
