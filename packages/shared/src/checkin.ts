import { z } from "zod";
import { isoDateSchema } from "./dates.js";
import { checkInSchema } from "./guests.js";

/**
 * Check-in online: el huésped deja sus datos antes de llegar, con un enlace privado de su
 * reserva. Recepción los ve al hacer el check-in y solo comprueba.
 */

/** El secreto del enlace (va tras la «#» de la dirección: no viaja en los registros). */
export const checkinTokenSchema = z.object({ token: z.string().min(20).max(100) });
export type CheckinToken = z.infer<typeof checkinTokenSchema>;

/** Lo que ve quien abre el enlace. Ningún dato personal: el enlace se reenvía fácil. */
export const publicCheckinSchema = z.object({
  hotelName: z.string(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  adults: z.number().int(),
  children: z.number().int(),
  /** Ya envió sus datos: puede volver a enviarlos hasta que lleguen. */
  submitted: z.boolean(),
  /** Hoy en el hotel: la edad (y con ella el documento) se cuenta con esta fecha. */
  today: isoDateSchema,
});
export type PublicCheckin = z.infer<typeof publicCheckinSchema>;

export const onlineCheckinSchema = checkinTokenSchema.extend(checkInSchema.shape);
export type OnlineCheckinInput = z.infer<typeof onlineCheckinSchema>;
