import { z } from "zod";
import { isoDateSchema } from "./dates.js";
import { penaltySchema } from "./rates.js";

/**
 * Reserva y pago en la web del hotel (y, con las mismas reglas, desde una IA): una página
 * pública por hotel donde el huésped ve disponibilidad y precio, y paga con tarjeta.
 */

/** Comisión de hostar.ia en las reservas que llegan por una IA: todo incluido, tarjeta también. */
export const AI_COMMISSION = 0.04;

export const bookingSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Solo letras sin acentos, números y guiones");

export const PAYMENT_ACCOUNT_STATES = ["missing", "pending", "ready"] as const;

export const bookingSettingsSchema = z.object({
  enabled: z.boolean(),
  slug: z.string().nullable(),
  city: z.string(),
  payments: z.enum(PAYMENT_ACCOUNT_STATES),
  /** La dirección que el hotel pone en su web; null sin dirección elegida. */
  url: z.string().nullable(),
});
export type BookingSettings = z.infer<typeof bookingSettingsSchema>;

export const updateBookingSettingsSchema = z.object({
  enabled: z.boolean(),
  slug: bookingSlugSchema,
  city: z.string().trim().min(1).max(80),
});
export type UpdateBookingSettingsInput = z.infer<typeof updateBookingSettingsSchema>;

export const paymentOnboardingSchema = z.object({ url: z.url() });

export const publicHotelSchema = z.object({
  name: z.string(),
  city: z.string(),
  currency: z.string(),
  /** Hoy en el hotel: la primera llegada posible. */
  today: isoDateSchema,
});
export type PublicHotel = z.infer<typeof publicHotelSchema>;

export const staySearchSchema = z.object({
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  adults: z.coerce.number().int().min(1).max(20),
  children: z.coerce.number().int().min(0).max(20).default(0),
});
export type StaySearch = z.infer<typeof staySearchSchema>;

export const offerSchema = z.object({
  roomTypeId: z.uuid(),
  roomType: z.string(),
  description: z.string(),
  ratePlanId: z.uuid(),
  ratePlan: z.string(),
  totalCents: z.number().int(),
  /** Días antes de la llegada hasta los que cancelar es gratis; null = no reembolsable. */
  freeCancellationDays: z.number().int().nullable(),
  penalty: penaltySchema,
});
export type Offer = z.infer<typeof offerSchema>;

export const offersSchema = z.array(offerSchema);

export const createBookingSchema = staySearchSchema.extend({
  roomTypeId: z.uuid(),
  ratePlanId: z.uuid(),
  guestName: z.string().trim().min(3).max(200),
  guestEmail: z.email().max(200),
  guestPhone: z.string().trim().min(6).max(40),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const createdBookingSchema = z.object({
  paymentUrl: z.url(),
  totalCents: z.number().int(),
  /** Hasta cuándo se guarda la habitación sin pagar. */
  expiresAt: z.string(),
});
export type CreatedBooking = z.infer<typeof createdBookingSchema>;

export const bookingStatusSchema = z.object({
  status: z.enum(["pending", "paid", "expired"]),
  code: z.string(),
  hotelName: z.string(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  totalCents: z.number().int(),
  currency: z.string(),
});
export type BookingStatus = z.infer<typeof bookingStatusSchema>;
