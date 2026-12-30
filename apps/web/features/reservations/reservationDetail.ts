import {
  addDays,
  cancellationFee,
  type DailyRate,
  daysBetween,
  type IsoDate,
  moveReservationSchema,
  type ReservationDetail,
  type ReservationStatus,
  updateReservationSchema,
} from "@hostaria/shared";
import { parseForm } from "@/lib/form";
import type { Translate, TranslationKey } from "@/lib/i18n";
import { emptyReservation, previewQuote, type QuotePreview } from "./newReservation";

/**
 * Funciones puras de la ficha de reserva. Las reglas de estado son las mismas que aplica la
 * API (reservations.service): aquí solo deciden qué botones se enseñan y qué se avisa antes.
 */

/** El nombre de cada estado: claves del diccionario, se traducen con `t`. */
export const STATUS_KEYS: Record<ReservationStatus, TranslationKey> = {
  confirmed: "status.confirmed",
  checked_in: "status.checked_in",
  checked_out: "status.checked_out",
  cancelled: "status.cancelled",
};
export const STATUS_TONES = {
  confirmed: "action",
  checked_in: "ok",
  checked_out: "neutral",
  cancelled: "danger",
} as const satisfies Record<ReservationStatus, string>;

/** Cancelada o con salida hecha es historia: ya no se toca. */
export const isOpen = (status: ReservationStatus) =>
  status === "confirmed" || status === "checked_in";
/** Solo se cancela lo que aún no ha llegado; un alojado se va con un check-out (fase 3). */
export const canCancel = (status: ReservationStatus) => status === "confirmed";

// ── Cancelación ──────────────────────────────────────────────────────────────────
type CancellationInfo = {
  feeCents: number;
  /** Último día en que aún se cancela gratis; null si no es reembolsable. */
  deadline: IsoDate | null;
  free: boolean;
};

export const cancellationInfo = (
  reservation: ReservationDetail,
  today: IsoDate,
): CancellationInfo => {
  const { freeCancellationDays, penalty } = reservation.cancellationPolicy;
  const feeCents = cancellationFee(
    { checkIn: reservation.checkIn, freeCancellationDays, penalty, nightly: reservation.nightly },
    today,
  );
  const deadline =
    freeCancellationDays === null ? null : addDays(reservation.checkIn, -freeCancellationDays);
  return { feeCents, deadline, free: feeCents === 0 };
};

// ── Datos del huésped (PATCH) ───────────────────────────────────────────────────
export type GuestValues = {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  adults: string;
  children: string;
  notes: string;
};
type GuestField = keyof GuestValues;

export const guestValues = (reservation: ReservationDetail): GuestValues => ({
  guestName: reservation.guestName,
  guestEmail: reservation.guestEmail ?? "",
  guestPhone: reservation.guestPhone ?? "",
  adults: String(reservation.adults),
  children: String(reservation.children),
  notes: reservation.notes,
});

const blankToNull = (value: string) => (value.trim() === "" ? null : value);
const toInt = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));

/** Solo lo que cambió: el PATCH dice qué se modifica y la auditoría lo agradecerá. */
export const guestChanges = (reservation: ReservationDetail, values: GuestValues) => {
  const next = {
    guestName: values.guestName.trim(),
    guestEmail: blankToNull(values.guestEmail.trim().toLowerCase()),
    guestPhone: blankToNull(values.guestPhone.trim()),
    adults: toInt(values.adults),
    children: toInt(values.children),
    notes: values.notes.trim(),
  };
  return Object.fromEntries(
    Object.entries(next).filter(([field, value]) => value !== reservation[field as GuestField]),
  ) as Partial<typeof next>;
};

export const parseGuest = (changes: ReturnType<typeof guestChanges>, t: Translate) =>
  parseForm<typeof updateReservationSchema, GuestField>(
    updateReservationSchema,
    changes,
    {
      guestName: t("reservations.form.guestName"),
      guestEmail: t("reservations.form.guestEmail"),
      guestPhone: t("reservations.form.guestPhone"),
      adults: t("reservations.form.adults"),
      children: t("reservations.form.children"),
      notes: t("reservations.form.notes"),
    },
    t,
  );

// ── Cambiar fechas o habitación (move) ──────────────────────────────────────────
export type MoveValues = { checkIn: string; checkOut: string; roomTypeId: string; roomId: string };
type MoveField = keyof MoveValues;

export const moveValues = (reservation: ReservationDetail): MoveValues => ({
  checkIn: reservation.checkIn,
  checkOut: reservation.checkOut,
  roomTypeId: reservation.roomTypeId,
  roomId: reservation.roomId ?? "",
});

export const moveChanges = (reservation: ReservationDetail, values: MoveValues) => {
  const changes: {
    checkIn?: string;
    checkOut?: string;
    roomTypeId?: string;
    roomId?: string | null;
  } = {};
  if (values.checkIn !== reservation.checkIn) changes.checkIn = values.checkIn;
  if (values.checkOut !== reservation.checkOut) changes.checkOut = values.checkOut;
  if (values.roomTypeId !== reservation.roomTypeId) changes.roomTypeId = values.roomTypeId;
  const roomId = values.roomId || null;
  if (roomId !== reservation.roomId) changes.roomId = roomId;
  // La API valida "salida después de llegada" solo si llegan las dos: se mandan juntas.
  if (changes.checkIn || changes.checkOut) {
    changes.checkIn = values.checkIn;
    changes.checkOut = values.checkOut;
  }
  return changes;
};

export const parseMove = (changes: ReturnType<typeof moveChanges>, t: Translate) =>
  parseForm<typeof moveReservationSchema, MoveField>(
    moveReservationSchema,
    changes,
    { checkIn: t("reservations.form.checkIn"), roomTypeId: t("reservations.form.roomType") },
    t,
  );

/** Cambiar a un tipo nuevo deja la habitación vacía si no era de ese tipo. */
export const updateMoveValues = <F extends MoveField>(
  values: MoveValues,
  field: F,
  value: MoveValues[F],
): MoveValues => {
  const next = { ...values, [field]: value };
  if (field === "roomTypeId" && value !== values.roomTypeId) next.roomId = "";
  if (
    field === "checkIn" &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(value)) &&
    next.checkOut <= String(value)
  ) {
    // Mover la llegada conserva las noches: es lo que se espera al "correr" una reserva.
    next.checkOut = addDays(
      String(value),
      Math.max(1, daysBetween(values.checkIn, values.checkOut)),
    );
  }
  return next;
};

/**
 * Qué pasa con el precio. Solo cambiar de habitación dentro del mismo tipo lo conserva; cambiar
 * fechas o tipo lo recalcula con las tarifas de hoy (lo mismo que hace la API).
 */
export const movePreview = (
  reservation: ReservationDetail,
  values: MoveValues,
  rates: DailyRate[] | undefined,
): { kind: "same_price" } | { kind: "requote"; quote: QuotePreview } => {
  const staysChanged =
    values.checkIn !== reservation.checkIn ||
    values.checkOut !== reservation.checkOut ||
    values.roomTypeId !== reservation.roomTypeId;
  if (!staysChanged) return { kind: "same_price" };
  const stay = {
    ...emptyReservation(values.checkIn, values.checkOut),
    roomTypeId: values.roomTypeId,
    ratePlanId: reservation.ratePlanId,
  };
  return { kind: "requote", quote: previewQuote(stay, rates) };
};
