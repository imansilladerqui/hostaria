import { z } from "zod";
import { daysBetween, type IsoDate, isoDateSchema } from "./dates.js";
import { penaltySchema } from "./rates.js";
import { atLeastOneField } from "./validation.js";

export const RESERVATION_STATUSES = [
  "confirmed",
  "checked_in",
  "checked_out",
  "cancelled",
] as const;
export const reservationStatusSchema = z.enum(RESERVATION_STATUSES);
export type ReservationStatus = z.infer<typeof reservationStatusSchema>;

/** De dónde llegó la reserva. Los portales entran por Channex en la fase 7. */
export const RESERVATION_SOURCES = [
  "direct",
  "booking",
  "expedia",
  "airbnb",
  "other",
  "web",
  "ai",
] as const;
export const reservationSourceSchema = z.enum(RESERVATION_SOURCES);

export const MAX_STAY_NIGHTS = 60;

/** R-0142: el número que ve recepción. Por dentro, la reserva se identifica por su uuid. */
export const formatReservationCode = (code: number) => `R-${String(code).padStart(4, "0")}`;

const stayIsValid = (value: { checkIn?: string; checkOut?: string }) => {
  if (value.checkIn === undefined || value.checkOut === undefined) return true;
  const nights = daysBetween(value.checkIn, value.checkOut);
  return nights >= 1 && nights <= MAX_STAY_NIGHTS;
};
const stayError = {
  message: `La salida va después de la llegada, y como mucho ${MAX_STAY_NIGHTS} noches`,
  path: ["checkOut"],
  params: { code: "stayInvalid", max: MAX_STAY_NIGHTS },
};

const guestFields = z.object({
  adults: z.number().int().min(1).max(12),
  children: z.number().int().min(0).max(12),
  guestName: z.string().trim().min(2).max(120),
  guestEmail: z.email().trim().toLowerCase().nullable(),
  guestPhone: z.string().trim().min(6).max(40).nullable(),
  notes: z.string().trim().max(2000),
});

export const createReservationSchema = guestFields
  .extend({
    roomTypeId: z.uuid(),
    /** null = sin habitación asignada todavía (lo normal en reservas de portales). */
    roomId: z.uuid().nullable().default(null),
    ratePlanId: z.uuid(),
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    children: guestFields.shape.children.default(0),
    guestEmail: guestFields.shape.guestEmail.default(null),
    guestPhone: guestFields.shape.guestPhone.default(null),
    notes: guestFields.shape.notes.default(""),
    source: reservationSourceSchema.default("direct"),
    /** Id de la reserva en el portal: evita importar dos veces la misma (fase 7). */
    externalRef: z.string().trim().min(1).max(64).nullable().default(null),
  })
  .refine(stayIsValid, stayError);
export type CreateReservationInput = z.infer<typeof createReservationSchema>;

/** Modificar datos que no cambian ni fechas, ni habitación, ni precio. */
export const updateReservationSchema = guestFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, atLeastOneField);
export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;

/** Mover: lo que hace arrastrar una barra en el planning. */
export const moveReservationSchema = z
  .object({
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    roomTypeId: z.uuid(),
    roomId: z.uuid().nullable(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, atLeastOneField)
  .refine(stayIsValid, stayError);
export type MoveReservationInput = z.infer<typeof moveReservationSchema>;

export const reservationNightSchema = z.object({
  date: isoDateSchema,
  amountCents: z.number().int(),
});
export type ReservationNight = z.infer<typeof reservationNightSchema>;

export const reservationSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  status: reservationStatusSchema,
  source: reservationSourceSchema,
  externalRef: z.string().nullable(),
  roomTypeId: z.uuid(),
  roomId: z.uuid().nullable(),
  ratePlanId: z.uuid(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  nights: z.number().int(),
  adults: z.number().int(),
  children: z.number().int(),
  guestName: z.string(),
  guestEmail: z.string().nullable(),
  guestPhone: z.string().nullable(),
  notes: z.string(),
  totalCents: z.number().int(),
  cancellationFeeCents: z.number().int().nullable(),
  cancelledAt: z.string().nullable(),
  /** Cuándo envió el huésped sus datos por el check-in online; null si no lo ha hecho. */
  onlineCheckinAt: z.string().nullable(),
  /** Cobro online (web del hotel o IA). `none`: se cobra en el hotel o en el portal. */
  payment: z.enum(["none", "pending", "paid"]),
});
export type Reservation = z.infer<typeof reservationSchema>;

export const reservationDetailSchema = reservationSchema.extend({
  nightly: z.array(reservationNightSchema),
  /** Copia de la política al reservar: si el hotel la cambia después, esta reserva no cambia. */
  cancellationPolicy: z.object({
    freeCancellationDays: z.number().int().nullable(),
    penalty: penaltySchema,
  }),
});
export type ReservationDetail = z.infer<typeof reservationDetailSchema>;

const rangeQuery = (maxDays: number) =>
  z.object({ from: isoDateSchema, to: isoDateSchema }).refine(
    (value) => {
      const days = daysBetween(value.from, value.to);
      return days >= 0 && days < maxDays;
    },
    {
      message: `El rango va de "from" a "to" y no puede superar ${maxDays} días`,
      path: ["to"],
      params: { code: "rangeTooLong", max: maxDays },
    },
  );

export const reservationsQuerySchema = rangeQuery(92);
export type ReservationsQuery = z.infer<typeof reservationsQuerySchema>;

export const planningQuerySchema = rangeQuery(62);
export type PlanningQuery = z.infer<typeof planningQuerySchema>;

export const planningSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  roomTypes: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      rooms: z.array(
        z.object({ id: z.uuid(), number: z.string(), floor: z.number().int().nullable() }),
      ),
      /** Habitaciones que aún se pueden vender, por noche, de `from` a `to`. */
      free: z.array(z.object({ date: isoDateSchema, free: z.number().int() })),
    }),
  ),
  reservations: z.array(
    reservationSchema.pick({
      id: true,
      code: true,
      status: true,
      source: true,
      roomTypeId: true,
      roomId: true,
      checkIn: true,
      checkOut: true,
      guestName: true,
      totalCents: true,
    }),
  ),
});
export type Planning = z.infer<typeof planningSchema>;

// ─── Reglas del dominio: funciones puras, sin base de datos, fáciles de probar ───

export type StayQuote =
  | { ok: true; nightly: ReservationNight[]; totalCents: number }
  | { ok: false; reason: "missing_rates"; dates: IsoDate[] }
  | { ok: false; reason: "min_stay"; minStay: number };

/**
 * El precio de una estancia es la suma de sus noches. Si falta el precio de alguna noche,
 * no se vende (mejor no vender que vender a 0 €). La estancia mínima la marca la noche de llegada.
 */
export const quoteStay = (
  nights: IsoDate[],
  rates: ReadonlyMap<IsoDate, { amountCents: number; minStay: number }>,
): StayQuote => {
  const missing = nights.filter((date) => !rates.has(date));
  if (missing.length > 0) return { ok: false, reason: "missing_rates", dates: missing };
  const first = nights[0];
  const minStay = first ? (rates.get(first)?.minStay ?? 1) : 1;
  if (nights.length < minStay) return { ok: false, reason: "min_stay", minStay };
  const nightly = nights.map((date) => ({ date, amountCents: rates.get(date)?.amountCents ?? 0 }));
  return {
    ok: true,
    nightly,
    totalCents: nightly.reduce((sum, night) => sum + night.amountCents, 0),
  };
};

/**
 * Cuánto se cobra si se cancela hoy. "Gratis hasta 2 días antes" con llegada el 23:
 * el 21 aún es gratis; el 22 ya se aplica la penalización. Sin días (null) = no reembolsable.
 */
export const cancellationFee = (
  stay: {
    checkIn: IsoDate;
    freeCancellationDays: number | null;
    penalty: z.infer<typeof penaltySchema>;
    nightly: ReservationNight[];
  },
  today: IsoDate,
): number => {
  if (
    stay.freeCancellationDays !== null &&
    daysBetween(today, stay.checkIn) >= stay.freeCancellationDays
  ) {
    return 0;
  }
  if (stay.penalty === "first_night") return stay.nightly[0]?.amountCents ?? 0;
  return stay.nightly.reduce((sum, night) => sum + night.amountCents, 0);
};
