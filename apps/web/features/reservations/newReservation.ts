import {
  addDays,
  type CreateReservationInput,
  createReservationSchema,
  type DailyRate,
  daysBetween,
  type IsoDate,
  quoteStay,
  type RatePlan,
  type Room,
  type RoomType,
  stayNights,
} from "@hostaria/shared";
import { parseForm } from "@/lib/form";
import type { Translate } from "@/lib/i18n";

/**
 * Núcleo puro de «Nueva reserva»: valores del formulario → cuerpo de la API, y el precio
 * que verá recepción antes de guardar. Usa las MISMAS funciones que el backend
 * (`createReservationSchema`, `quoteStay`): lo que se ve aquí es lo que cobrará.
 */

/** Lo que hay en los campos: todo texto o número, como lo da el HTML. */
export type NewReservationValues = {
  checkIn: IsoDate;
  checkOut: IsoDate;
  roomTypeId: string;
  /** "" = sin habitación asignada. */
  roomId: string;
  ratePlanId: string;
  adults: number;
  children: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  notes: string;
};

export type NewReservationField = keyof NewReservationValues;

export const emptyReservation = (checkIn: IsoDate, checkOut: IsoDate): NewReservationValues => ({
  checkIn,
  checkOut,
  roomTypeId: "",
  roomId: "",
  ratePlanId: "",
  adults: 2,
  children: 0,
  guestName: "",
  guestEmail: "",
  guestPhone: "",
  notes: "",
});

/** Mensajes por campo, en el idioma de la persona. Los de Zod por defecto son técnicos y en inglés. */
const fieldMessages = (t: Translate): Partial<Record<NewReservationField, string>> => ({
  roomTypeId: t("newRes.form.roomType"),
  ratePlanId: t("newRes.form.ratePlan"),
  checkIn: t("newRes.form.checkIn"),
  guestName: t("newRes.form.guestName"),
  guestEmail: t("newRes.form.guestEmail"),
  guestPhone: t("newRes.form.guestPhone"),
  adults: t("reservations.form.adults"),
  children: t("reservations.form.children"),
  notes: t("newRes.form.notes"),
});

const blankToNull = (value: string) => (value.trim() === "" ? null : value);

type ParsedReservation =
  | { ok: true; data: CreateReservationInput }
  | { ok: false; errors: Partial<Record<NewReservationField, string>> };

/** Valida con el esquema compartido. Un campo vacío opcional se envía como null, no como "". */
export const toPayload = (values: NewReservationValues, t: Translate): ParsedReservation =>
  // parseForm traduce también las reglas con código (p. ej. salida antes de llegada).
  parseForm<typeof createReservationSchema, NewReservationField>(
    createReservationSchema,
    {
      ...values,
      roomId: blankToNull(values.roomId),
      guestEmail: blankToNull(values.guestEmail),
      guestPhone: blankToNull(values.guestPhone),
    },
    fieldMessages(t),
    t,
  );

export type QuotePreview =
  | { state: "incomplete" }
  | {
      state: "ok";
      nights: number;
      totalCents: number;
      nightly: { date: IsoDate; amountCents: number }[];
    }
  | { state: "missing_rates"; dates: IsoDate[] }
  | { state: "min_stay"; minStay: number };

/** El precio antes de guardar, con la regla del backend: sin precio o sin estancia mínima, no se vende. */
export const previewQuote = (
  values: NewReservationValues,
  rates: DailyRate[] | undefined,
): QuotePreview => {
  if (!values.roomTypeId || !values.ratePlanId || !rates || nightsOf(values) === 0)
    return { state: "incomplete" };
  const nights = stayNights(values.checkIn, values.checkOut);
  if (nights.length === 0) return { state: "incomplete" };
  const own = new Map(
    rates
      .filter(
        (rate) => rate.ratePlanId === values.ratePlanId && rate.roomTypeId === values.roomTypeId,
      )
      .map((rate) => [rate.date, rate] as const),
  );
  const quote = quoteStay(nights, own);
  if (quote.ok)
    return {
      state: "ok",
      nights: nights.length,
      totalCents: quote.totalCents,
      nightly: quote.nightly,
    };
  return quote.reason === "missing_rates"
    ? { state: "missing_rates", dates: quote.dates }
    : { state: "min_stay", minStay: quote.minStay };
};

/** Avisa antes de enviar si no caben: el backend respondería 422 con el mismo motivo. */
export const capacityProblem = (
  type: RoomType | undefined,
  values: NewReservationValues,
  t: Translate,
) =>
  type && values.adults + values.children > type.maxOccupancy
    ? t("newRes.capacity", { max: type.maxOccupancy })
    : null;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Noches de la estancia. Un campo de fecha vacío (el usuario lo borró) cuenta como 0, sin romper. */
export const nightsOf = (values: NewReservationValues) =>
  ISO_DATE.test(values.checkIn) && ISO_DATE.test(values.checkOut)
    ? Math.max(0, daysBetween(values.checkIn, values.checkOut))
    : 0;

export const sellableTypes = (types: RoomType[] | undefined) =>
  (types ?? []).filter((type) => type.active).sort((a, b) => a.sortOrder - b.sortOrder);

export const sellablePlans = (plans: RatePlan[] | undefined) =>
  (plans ?? []).filter((plan) => plan.active);

export const roomsOfType = (rooms: Room[] | undefined, roomTypeId: string) =>
  (rooms ?? [])
    .filter((room) => room.active && room.roomTypeId === roomTypeId)
    .sort((a, b) => a.number.localeCompare(b.number, "es", { numeric: true }));

/**
 * Cambiar un campo puede invalidar otros: si cambia el tipo, la habitación elegida ya no vale;
 * si la llegada pasa a ser posterior a la salida, se conserva el número de noches.
 */
export const updateValues = <F extends NewReservationField>(
  values: NewReservationValues,
  field: F,
  value: NewReservationValues[F],
): NewReservationValues => {
  const next = { ...values, [field]: value };
  if (field === "roomTypeId" && value !== values.roomTypeId) next.roomId = "";
  if (
    field === "checkIn" &&
    typeof value === "string" &&
    ISO_DATE.test(value) &&
    value >= values.checkOut
  ) {
    next.checkOut = addDays(value, Math.max(1, nightsOf(values)));
  }
  return next;
};
