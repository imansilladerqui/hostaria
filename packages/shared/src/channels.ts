import { z } from "zod";
import { isoDateSchema } from "./dates.js";

/**
 * Portales: Booking, Expedia, Airbnb y otros a través de Channex. hostar.ia manda la
 * disponibilidad y los precios, y recoge cada reserva nueva, modificada o cancelada.
 */
export const CHANNEL_OTAS = ["booking", "expedia", "airbnb", "other"] as const;
export const channelOtaSchema = z.enum(CHANNEL_OTAS);
export type ChannelOta = z.infer<typeof channelOtaSchema>;

export const CHANNEL_BOOKING_STATUSES = ["new", "modified", "cancelled"] as const;

/**
 * Una revisión de una reserva de portal, tal como la manda Channex: la reserva ENTERA, no el
 * cambio. Así se aplica el estado (el último gana) y da igual el orden en que lleguen.
 */
export const channelBookingSchema = z.object({
  /** Id de esta revisión en Channex: un aviso repetido trae el mismo y no se aplica dos veces. */
  revisionId: z.string().min(1).max(64),
  propertyId: z.string().min(1).max(64),
  ota: channelOtaSchema,
  /** El localizador del portal (el número de reserva de Booking, por ejemplo). */
  otaReservationId: z.string().min(1).max(64),
  /** Sube con cada cambio de la misma reserva: una revisión vieja que llega tarde se descarta. */
  revision: z.number().int().min(1),
  status: z.enum(CHANNEL_BOOKING_STATUSES),
  roomTypeId: z.uuid(),
  ratePlanId: z.uuid(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  adults: z.number().int().min(1).max(20),
  children: z.number().int().min(0).max(20),
  guestName: z.string().trim().min(1).max(200),
  guestEmail: z.email().nullable(),
  /** Lo que pagó el huésped en el portal, con IVA. Manda sobre nuestras tarifas. */
  totalCents: z.number().int().positive(),
  currency: z.string().length(3),
});
export type ChannelBooking = z.infer<typeof channelBookingSchema>;

/** Qué pasó al aplicar una revisión. */
export const CHANNEL_OUTCOMES = ["created", "updated", "cancelled", "stale", "failed"] as const;
export type ChannelOutcome = (typeof CHANNEL_OUTCOMES)[number];

export const channelEventSchema = z.object({
  id: z.string(),
  ota: channelOtaSchema,
  otaReservationId: z.string(),
  outcome: z.enum(CHANNEL_OUTCOMES),
  /** El portal vendió una noche que ya no estaba libre: hay que recolocar o cancelar. */
  overbooked: z.boolean(),
  via: z.enum(["webhook", "reconcile"]),
  detail: z.string().nullable(),
  reservationId: z.uuid().nullable(),
  reservationCode: z.string().nullable(),
  guestName: z.string(),
  receivedAt: z.string(),
});
export type ChannelEvent = z.infer<typeof channelEventSchema>;

export const channelReconciliationSchema = z.object({
  at: z.string(),
  /** Reservas que Channex tenía en el periodo. */
  fetched: z.number().int(),
  /** Las que faltaban o habían cambiado aquí: avisos perdidos que la reconciliación recupera. */
  applied: z.number().int(),
  /** Días de disponibilidad y precios que se vuelven a enviar enteros. */
  pushedDays: z.number().int(),
});
export type ChannelReconciliation = z.infer<typeof channelReconciliationSchema>;

export const channelStatusSchema = z.object({
  connected: z.boolean(),
  propertyId: z.string().nullable(),
  updates: z.object({
    pending: z.number().int(),
    failed: z.number().int(),
    lastSentAt: z.string().nullable(),
    lastError: z.string().nullable(),
  }),
  events: z.array(channelEventSchema),
  lastReconciliation: channelReconciliationSchema.nullable(),
});
export type ChannelStatus = z.infer<typeof channelStatusSchema>;
