import { z } from "zod";

/**
 * Una noche de hotel es un día del calendario ("2027-03-14"), no un instante.
 * Trabajamos con strings ISO y aritmética en UTC para que ningún huso horario
 * mueva una fecha al día anterior.
 */
export const isoDateSchema = z.iso.date();
export type IsoDate = z.infer<typeof isoDateSchema>;

const DAY_MS = 86_400_000;

const toUtc = (date: IsoDate) => Date.parse(`${date}T00:00:00Z`);
const fromUtc = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: IsoDate, days: number): IsoDate =>
  fromUtc(toUtc(date) + days * DAY_MS);

/** Días entre dos fechas: daysBetween("2027-01-01", "2027-01-03") = 2. */
export const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((toUtc(to) - toUtc(from)) / DAY_MS);

/** Día de la semana ISO: 1 = lunes … 7 = domingo. */
export const isoWeekday = (date: IsoDate) => {
  const day = new Date(toUtc(date)).getUTCDay();
  return day === 0 ? 7 : day;
};

/** Todas las fechas de `from` a `to`, ambas incluidas. */
export const eachDate = (from: IsoDate, to: IsoDate): IsoDate[] =>
  Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => addDays(from, index));

/** La fecha de hoy en el huso horario del hotel: a las 00:30 en Madrid ya es mañana, aunque en UTC no. */
export const todayIn = (timeZone: string, now: Date = new Date()): IsoDate =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

/** Las noches de una estancia: llegada el 23 y salida el 27 son las noches del 23, 24, 25 y 26. */
export const stayNights = (checkIn: IsoDate, checkOut: IsoDate): IsoDate[] =>
  daysBetween(checkIn, checkOut) <= 0 ? [] : eachDate(checkIn, addDays(checkOut, -1));
