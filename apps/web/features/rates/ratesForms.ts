import {
  addDays,
  bulkRatesSchema,
  type CancellationPolicy,
  createCancellationPolicySchema,
  createRatePlanSchema,
  type DailyRate,
  eachDate,
  type IsoDate,
  isoWeekday,
  type MealPlan,
  type Planning,
  type RatePlan,
  type RoomType,
} from "@hostaria/shared";
import { eurosToCents, parseForm } from "@/lib/form";
import type { Translate, TranslationKey } from "@/lib/i18n";

/** Funciones puras de la pantalla de Tarifas. Se prueban sin React ni red. */

/** La clave del nombre de cada régimen (lib/i18n.ts). */
export const MEAL_KEYS: Record<MealPlan, TranslationKey> = {
  room_only: "meal.room_only",
  breakfast: "meal.breakfast",
  half_board: "meal.half_board",
  full_board: "meal.full_board",
};

const PENALTY_KEYS = {
  first_night: "penalty.first_night",
  full_stay: "penalty.full_stay",
} as const satisfies Record<CancellationPolicy["penalty"], TranslationKey>;

/** La política en una frase, como se la diría recepción al huésped, en el idioma de `t`. */
export const describePolicy = (
  policy: Pick<CancellationPolicy, "freeCancellationDays" | "penalty">,
  t: Translate,
) => {
  const penalty = t(PENALTY_KEYS[policy.penalty]);
  if (policy.freeCancellationDays === null) return t("policy.nonRefundable", { penalty });
  const days = policy.freeCancellationDays;
  const until = days === 0 ? t("policy.untilArrivalDay") : t("policy.untilDays", { count: days });
  return t("policy.free", { until, penalty });
};

// ── Políticas de cancelación ─────────────────────────────────────────────────────
type PolicyValues = {
  name: string;
  refundable: boolean;
  freeCancellationDays: string;
  penalty: CancellationPolicy["penalty"];
};
type PolicyField = keyof PolicyValues;

export const policyValues = (policy: CancellationPolicy | null): PolicyValues => ({
  name: policy?.name ?? "",
  refundable: policy ? policy.freeCancellationDays !== null : true,
  freeCancellationDays: String(policy?.freeCancellationDays ?? 2),
  penalty: policy?.penalty ?? "first_night",
});

export const parsePolicy = (values: PolicyValues, t: Translate) =>
  parseForm<typeof createCancellationPolicySchema, PolicyField>(
    createCancellationPolicySchema,
    {
      name: values.name,
      penalty: values.penalty,
      freeCancellationDays: values.refundable
        ? values.freeCancellationDays.trim() === ""
          ? Number.NaN
          : Number(values.freeCancellationDays)
        : null,
    },
    { name: t("rates.form.policyName"), freeCancellationDays: t("rates.form.freeDays") },
    t,
  );

// ── Planes de tarifa ──────────────────────────────────────────────────────────────
type PlanValues = {
  code: string;
  name: string;
  mealPlan: MealPlan;
  cancellationPolicyId: string;
  active: boolean;
};
type PlanField = keyof PlanValues;

export const planValues = (plan: RatePlan | null, defaultPolicyId = ""): PlanValues => ({
  code: plan?.code ?? "",
  name: plan?.name ?? "",
  mealPlan: plan?.mealPlan ?? "room_only",
  cancellationPolicyId: plan?.cancellationPolicyId ?? defaultPolicyId,
  active: plan?.active ?? true,
});

export const parsePlan = (values: PlanValues, t: Translate) =>
  parseForm<typeof createRatePlanSchema, PlanField>(
    createRatePlanSchema,
    values,
    {
      code: t("rates.form.planCode"),
      name: t("rates.form.planName"),
      cancellationPolicyId: t("rates.form.planPolicy"),
    },
    t,
  );

// ── Calendario de precios ─────────────────────────────────────────────────────────
/** Un mes a la vista: se ve el precio junto a lo llena que está cada noche. */
export const CALENDAR_DAYS = 30;

export type PriceCell = {
  date: IsoDate;
  amountCents: number | null;
  minStay: number;
  /** Ocupación de ese tipo esa noche (0 a 1), o null si aún no se sabe. */
  occupancy: number | null;
};
type PriceRow = { roomType: RoomType; cells: PriceCell[]; missing: number };

/**
 * La rejilla tipo × día de un plan. Las celdas sin precio cuentan como "faltan": sin precio
 * esa noche no se puede vender (la API rechaza la reserva), así que se marcan en rojo.
 */
export const buildCalendar = (
  types: RoomType[],
  rates: DailyRate[],
  ratePlanId: string,
  from: IsoDate,
  planning?: Planning,
): PriceRow[] => {
  const dates = eachDate(from, addDays(from, CALENDAR_DAYS - 1));
  const occupancyOf = occupancyLookup(planning);
  const byKey = new Map(
    rates
      .filter((rate) => rate.ratePlanId === ratePlanId)
      .map((rate) => [`${rate.roomTypeId}|${rate.date}`, rate]),
  );
  return types
    .filter((type) => type.active)
    .map((roomType) => {
      const cells = dates.map((date) => {
        const rate = byKey.get(`${roomType.id}|${date}`);
        return {
          date,
          amountCents: rate?.amountCents ?? null,
          minStay: rate?.minStay ?? 1,
          occupancy: occupancyOf(roomType.id, date),
        };
      });
      return { roomType, cells, missing: cells.filter((cell) => cell.amountCents === null).length };
    });
};

/**
 * Ocupación de un tipo una noche: las habitaciones vendidas entre las que tiene. Sale del
 * planning (los «libres» por noche que calcula el servidor), así cuadra con el Planning.
 */
export const occupancyLookup = (planning?: Planning) => {
  const byKey = new Map<string, number>();
  for (const type of planning?.roomTypes ?? []) {
    const rooms = type.rooms.length;
    for (const night of type.free)
      byKey.set(
        `${type.id}|${night.date}`,
        rooms === 0 ? 0 : Math.min(1, (rooms - night.free) / rooms),
      );
  }
  return (roomTypeId: string, date: IsoDate) => byKey.get(`${roomTypeId}|${date}`) ?? null;
};

export type NightRun = { from: IsoDate; to: IsoDate; minStay: number };

/**
 * Las noches elegidas, en tramos seguidos con la misma estancia mínima: la API cambia precios
 * por tramos (`from`–`to`), y así cada noche conserva su estancia mínima.
 */
export const nightRuns = (cells: Pick<PriceCell, "date" | "minStay">[]): NightRun[] => {
  const sorted = [...cells].sort((a, b) => a.date.localeCompare(b.date));
  const runs: NightRun[] = [];
  for (const cell of sorted) {
    const last = runs.at(-1);
    if (last && addDays(last.to, 1) === cell.date && last.minStay === cell.minStay)
      last.to = cell.date;
    else runs.push({ from: cell.date, to: cell.date, minStay: cell.minStay });
  }
  return runs;
};

/** Lunes = 1 … domingo = 7 (ISO). La inicial y el nombre, como claves de lib/i18n.ts. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7].map((value) => ({
  value,
  short: `weekday.${value}.short` as TranslationKey,
  label: `weekday.${value}.long` as TranslationKey,
}));

export type BulkValues = {
  from: string;
  to: string;
  weekdays: number[];
  roomTypeIds: string[];
  amount: string;
  minStay: string;
};
type BulkField = keyof BulkValues | "amountCents";

export const bulkValues = (
  from: IsoDate,
  to: IsoDate,
  roomTypeIds: string[],
  amountCents?: number | null,
  minStay = 1,
): BulkValues => ({
  from,
  to,
  weekdays: [],
  roomTypeIds,
  amount: amountCents ? String(amountCents / 100).replace(".", ",") : "",
  minStay: String(minStay),
});

export const parseBulk = (values: BulkValues, ratePlanId: string, t: Translate) =>
  parseForm<typeof bulkRatesSchema, BulkField>(
    bulkRatesSchema,
    {
      ratePlanId,
      from: values.from,
      to: values.to,
      weekdays: values.weekdays,
      roomTypeIds: values.roomTypeIds,
      amountCents: eurosToCents(values.amount) ?? Number.NaN,
      minStay: values.minStay.trim() === "" ? Number.NaN : Number(values.minStay),
    },
    {
      from: t("rates.form.from"),
      roomTypeIds: t("rates.form.types"),
      amountCents: t("rates.form.amount"),
      minStay: t("rates.form.minStay"),
    },
    t,
  );

/** Cuántas noches tocará el cambio: para que se vea antes de pulsar. */
export const bulkNightCount = (values: BulkValues) => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(values.from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(values.to) ||
    values.to < values.from
  )
    return 0;
  const dates = eachDate(values.from, values.to);
  const days =
    values.weekdays.length === 0
      ? dates
      : dates.filter((date) => values.weekdays.includes(isoWeekday(date)));
  return days.length * values.roomTypeIds.length;
};
