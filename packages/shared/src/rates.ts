import { z } from "zod";
import { daysBetween, isoDateSchema } from "./dates.js";
import { atLeastOneField } from "./validation.js";

export const MEAL_PLANS = ["room_only", "breakfast", "half_board", "full_board"] as const;
export const mealPlanSchema = z.enum(MEAL_PLANS);
export type MealPlan = z.infer<typeof mealPlanSchema>;

/** Qué se cobra si el huésped cancela fuera de plazo: la primera noche o la estancia entera. */
export const PENALTIES = ["first_night", "full_stay"] as const;
export const penaltySchema = z.enum(PENALTIES);

export const cancellationPolicySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Días antes de la llegada en que aún se cancela gratis. null = no reembolsable. */
  freeCancellationDays: z.number().int().nullable(),
  penalty: penaltySchema,
});
export type CancellationPolicy = z.infer<typeof cancellationPolicySchema>;

const policyFields = z.object({
  name: z.string().trim().min(2).max(80),
  freeCancellationDays: z.number().int().min(0).max(365).nullable(),
  penalty: penaltySchema,
});
export const createCancellationPolicySchema = policyFields;
export type CreateCancellationPolicyInput = z.infer<typeof createCancellationPolicySchema>;
export const updateCancellationPolicySchema = policyFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, atLeastOneField);
export type UpdateCancellationPolicyInput = z.infer<typeof updateCancellationPolicySchema>;

export const ratePlanSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  mealPlan: mealPlanSchema,
  cancellationPolicyId: z.uuid(),
  active: z.boolean(),
});
export type RatePlan = z.infer<typeof ratePlanSchema>;

const ratePlanFields = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,16}$/, "De 2 a 16 letras, números o guiones bajos"),
  name: z.string().trim().min(2).max(80),
  mealPlan: mealPlanSchema,
  cancellationPolicyId: z.uuid(),
  active: z.boolean(),
});
/** Defaults solo al crear: ver createRoomTypeSchema en rooms.ts. */
export const createRatePlanSchema = ratePlanFields.extend({
  active: ratePlanFields.shape.active.default(true),
});
export type CreateRatePlanInput = z.infer<typeof createRatePlanSchema>;
export const updateRatePlanSchema = ratePlanFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, atLeastOneField);
export type UpdateRatePlanInput = z.infer<typeof updateRatePlanSchema>;

/** Dinero siempre en céntimos enteros: 85,50 € = 8550. Nunca decimales en coma flotante. */
export const amountCentsSchema = z.number().int().min(100).max(1_000_000);

export const dailyRateSchema = z.object({
  ratePlanId: z.uuid(),
  roomTypeId: z.uuid(),
  date: isoDateSchema,
  amountCents: z.number().int(),
  minStay: z.number().int(),
});
export type DailyRate = z.infer<typeof dailyRateSchema>;

const MAX_QUERY_DAYS = 92;
const MAX_BULK_DAYS = 366;

const rangeIsValid = (maxDays: number) => (value: { from: string; to: string }) => {
  const days = daysBetween(value.from, value.to);
  return days >= 0 && days < maxDays;
};

export const ratesQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine(rangeIsValid(MAX_QUERY_DAYS), {
    message: `El rango va de "from" a "to" y no puede superar ${MAX_QUERY_DAYS} días`,
    path: ["to"],
    params: { code: "rangeTooLong", max: MAX_QUERY_DAYS },
  });
export type RatesQuery = z.infer<typeof ratesQuerySchema>;

/**
 * Cambio masivo de precios: "del 1 de julio al 31 de agosto, viernes y sábados, la doble
 * con desayuno a 150 €". Así se editan las temporadas: no son una tabla, son esta operación.
 */
export const bulkRatesSchema = z
  .object({
    ratePlanId: z.uuid(),
    roomTypeIds: z.array(z.uuid()).min(1).max(50),
    from: isoDateSchema,
    to: isoDateSchema,
    /** Días de la semana ISO (1 = lunes … 7 = domingo). Vacío o ausente = todos. */
    weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
    amountCents: amountCentsSchema,
    minStay: z.number().int().min(1).max(30).default(1),
  })
  .refine(rangeIsValid(MAX_BULK_DAYS), {
    message: `El rango va de "from" a "to" y no puede superar ${MAX_BULK_DAYS} días`,
    path: ["to"],
    params: { code: "rangeTooLong", max: MAX_BULK_DAYS },
  });
export type BulkRatesInput = z.infer<typeof bulkRatesSchema>;
