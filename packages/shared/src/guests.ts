import { z } from "zod";
import { addDays, daysBetween, type IsoDate, isoDateSchema } from "./dates.js";
import type { ReservationStatus } from "./reservations.js";

/**
 * Huéspedes, check-in y check-out. Los campos son los justos para registrar a quien se aloja: lo que no se guarda no se puede filtrar.
 */

export const DOCUMENT_TYPES = ["dni", "nie", "passport", "other"] as const;
export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
export type DocumentType = z.infer<typeof documentTypeSchema>;

export const SEXES = ["female", "male", "other"] as const;
export const sexSchema = z.enum(SEXES);
export type Sex = z.infer<typeof sexSchema>;

/** Desde los 14 años el parte exige documento (en España el DNI es obligatorio desde esa edad). */
export const DOCUMENT_REQUIRED_FROM_AGE = 14;

const DNI_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";

/** Sin espacios, guiones ni puntos, y en mayúsculas: «12.345.678-z» → «12345678Z». */
export const normalizeDocument = (value: string) => value.replace(/[\s.-]/g, "").toUpperCase();

/**
 * La letra del DNI es el número módulo 23 en una tabla fija; el NIE cambia X/Y/Z por 0/1/2.
 * Detecta un dígito mal tecleado antes de enviar el parte, que el Ministerio rechazaría.
 */
export const isValidSpanishId = (type: "dni" | "nie", raw: string) => {
  const value = normalizeDocument(raw);
  const match =
    type === "dni" ? /^(\d{8})([A-Z])$/.exec(value) : /^([XYZ]\d{7})([A-Z])$/.exec(value);
  if (!match?.[1] || !match[2]) return false;
  const digits = match[1].replace("X", "0").replace("Y", "1").replace("Z", "2");
  return DNI_LETTERS[Number(digits) % 23] === match[2];
};

/** Años cumplidos en una fecha. Con fechas ISO basta comparar mes-día como texto. */
export const ageOn = (birthDate: IsoDate, date: IsoDate) => {
  const years = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return date.slice(5) < birthDate.slice(5) ? years - 1 : years;
};

const countryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Código de país ISO de 3 letras (ESP, FRA…)");
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const guestInputSchema = z
  .object({
    firstName: text(60),
    lastName1: text(60),
    /** Obligatorio con DNI o NIE: los nombres españoles llevan dos apellidos. */
    lastName2: optionalText(60),
    birthDate: isoDateSchema,
    sex: sexSchema,
    nationality: countryCode,
    /** Null solo para menores de 14 (lo comprueba `travellerProblems`, que sabe la fecha). */
    documentType: documentTypeSchema.nullable(),
    documentNumber: z.string().transform(normalizeDocument).pipe(z.string().max(20)).nullable(),
    /** El «número de soporte» del DNI/NIE (IDESP…). El Ministerio lo pide para comprobarlo. */
    documentSupport: optionalText(20),
    email: z.email().trim().toLowerCase().nullable(),
    phone: optionalText(40),
    address: text(160),
    city: text(80),
    postalCode: text(12),
    country: countryCode,
  })
  .refine(
    (guest) =>
      !(guest.documentType === "dni" || guest.documentType === "nie") ||
      (guest.documentNumber !== null && isValidSpanishId(guest.documentType, guest.documentNumber)),
    {
      message: "El número de documento no es válido (revisa la letra)",
      path: ["documentNumber"],
      params: { code: "documentInvalid" },
    },
  )
  .refine((guest) => (guest.documentType === null) === (guest.documentNumber === null), {
    message: "Indica tipo y número de documento, o ninguno de los dos",
    path: ["documentNumber"],
    params: { code: "documentIncomplete" },
  });
export type GuestInput = z.infer<typeof guestInputSchema>;

/**
 * Editar la ficha fuera del check-in: completar el DNI de una reserva importada, corregir un
 * teléfono. Todo es opcional (se cambia solo lo que viene) y casi todo admite null, porque una
 * ficha puede existir con solo el nombre. Las reglas del documento se comprueban sobre la ficha
 * ya combinada, con `guestRecordProblem`.
 */
export const guestUpdateSchema = z
  .object({
    firstName: text(60),
    lastName1: text(60),
    lastName2: optionalText(60),
    birthDate: isoDateSchema.nullable(),
    sex: sexSchema.nullable(),
    nationality: countryCode.nullable(),
    documentType: documentTypeSchema.nullable(),
    documentNumber: z
      .string()
      .transform(normalizeDocument)
      .pipe(z.string().min(1).max(20))
      .nullable(),
    documentSupport: optionalText(20),
    email: z.email().trim().toLowerCase().nullable(),
    phone: optionalText(40),
    address: optionalText(160),
    city: optionalText(80),
    postalCode: optionalText(12),
    country: countryCode.nullable(),
  })
  .partial();
export type GuestUpdate = z.infer<typeof guestUpdateSchema>;

/** Lo que falla en el documento de una ficha ya combinada (lo que tenía + lo que cambia). */
export const guestRecordProblem = (
  guest: Pick<Guest, "documentType" | "documentNumber">,
): "documentIncomplete" | "documentInvalid" | null => {
  if ((guest.documentType === null) !== (guest.documentNumber === null))
    return "documentIncomplete";
  if (
    (guest.documentType === "dni" || guest.documentType === "nie") &&
    !isValidSpanishId(guest.documentType, guest.documentNumber ?? "")
  )
    return "documentInvalid";
  return null;
};

/**
 * La ficha de un huésped. Los datos del parte de viajeros (nacimiento, sexo, nacionalidad,
 * dirección) son null hasta el check-in: una reserva importada crea la ficha con nombre y
 * contacto, y se completa cuando llega.
 */
export const guestSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName1: z.string(),
  lastName2: z.string().nullable(),
  birthDate: isoDateSchema.nullable(),
  sex: sexSchema.nullable(),
  nationality: z.string().nullable(),
  documentType: documentTypeSchema.nullable(),
  documentNumber: z.string().nullable(),
  documentSupport: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  postalCode: z.string().nullable(),
  country: z.string().nullable(),
  /** Sus datos personales se borraron al cumplir el plazo legal: la ficha ya no se edita. */
  anonymized: z.boolean(),
});
export type Guest = z.infer<typeof guestSchema>;

/** «Ana García López». */
export const guestFullName = (guest: Pick<Guest, "firstName" | "lastName1" | "lastName2">) =>
  [guest.firstName, guest.lastName1, guest.lastName2].filter(Boolean).join(" ");

export const guestsQuerySchema = z.object({ q: z.string().trim().max(80).default("") });
export type GuestsQuery = z.infer<typeof guestsQuerySchema>;

/**
 * Para la lista de Huéspedes y la barra ⌘K: lo justo para reconocer a la persona. La ficha
 * completa (nacimiento, dirección, contacto) solo sale en la reserva, donde se necesita:
 * una búsqueda no debe volcar los datos personales de 50 personas.
 */
export const guestSummarySchema = guestSchema
  .pick({
    id: true,
    firstName: true,
    lastName1: true,
    lastName2: true,
    nationality: true,
    documentType: true,
    documentNumber: true,
    anonymized: true,
  })
  .extend({
    stays: z.number().int(),
    lastStay: z
      .object({ reservationId: z.uuid(), code: z.string(), checkIn: isoDateSchema })
      .nullable(),
  });
export type GuestSummary = z.infer<typeof guestSummarySchema>;

/** Cuántos por página en la lista de Huéspedes; 0 = todos. */
export const GUEST_PAGE_SIZES = [20, 50, 100, 0] as const;

export const guestsPageQuerySchema = guestsQuerySchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce
    .number()
    .int()
    .refine((size) => (GUEST_PAGE_SIZES as readonly number[]).includes(size))
    .default(20),
});
export type GuestsPageQuery = z.infer<typeof guestsPageQuerySchema>;

/** Una página del registro de huéspedes y cuántos hay en total con esa búsqueda. */
export const guestPageSchema = z.object({
  guests: z.array(guestSummarySchema),
  total: z.number().int(),
});
export type GuestPage = z.infer<typeof guestPageSchema>;

// ─── Check-in y check-out ────────────────────────────────────────────────────────────

/** El primero de la lista es el titular de la reserva. */
export const checkInSchema = z.object({
  guests: z.array(guestInputSchema).min(1).max(24),
});
export type CheckInInput = z.infer<typeof checkInSchema>;

export type CheckInProblem =
  | { code: "notConfirmed" }
  | { code: "noRoom" }
  | { code: "tooEarly"; checkIn: IsoDate }
  | { code: "tooLate"; checkOut: IsoDate };

/**
 * ¿Se puede hacer el check-in hoy? Desde el día de llegada hasta la víspera de la salida:
 * quien llega de madrugada lo hace "el día siguiente" y sigue siendo su estancia.
 */
export const checkInProblem = (
  reservation: {
    status: ReservationStatus;
    roomId: string | null;
    checkIn: IsoDate;
    checkOut: IsoDate;
  },
  today: IsoDate,
): CheckInProblem | null => {
  if (reservation.status !== "confirmed") return { code: "notConfirmed" };
  if (!reservation.roomId) return { code: "noRoom" };
  if (today < reservation.checkIn) return { code: "tooEarly", checkIn: reservation.checkIn };
  if (today >= reservation.checkOut) return { code: "tooLate", checkOut: reservation.checkOut };
  return null;
};

export type TravellerProblem =
  | { code: "travellerCount"; expected: number; got: number }
  | { code: "documentRequired"; index: number }
  | { code: "secondSurnameRequired"; index: number };

/**
 * Lo que la reserva sabe y el formulario no: cuántos viajan y la fecha (para la edad).
 * Todos los viajeros se registran; desde los 14 años, con documento.
 */
export const travellerProblems = (
  guests: GuestInput[],
  reservation: { adults: number; children: number },
  today: IsoDate,
): TravellerProblem[] => {
  const problems: TravellerProblem[] = [];
  const expected = reservation.adults + reservation.children;
  if (guests.length !== expected)
    problems.push({ code: "travellerCount", expected, got: guests.length });
  guests.forEach((guest, index) => {
    if (guest.documentType === null && ageOn(guest.birthDate, today) >= DOCUMENT_REQUIRED_FROM_AGE)
      problems.push({ code: "documentRequired", index });
    if ((guest.documentType === "dni" || guest.documentType === "nie") && !guest.lastName2)
      problems.push({ code: "secondSurnameRequired", index });
  });
  return problems;
};

/**
 * Check-out. Si se va antes de la fecha prevista, la estancia se acorta a hoy (las noches
 * que no duerme quedan libres para vender) y solo se cobran las noches dormidas.
 * Mínimo una noche: quien se va el mismo día de llegada paga esa noche.
 */
export const checkOutDate = (
  reservation: { checkIn: IsoDate; checkOut: IsoDate },
  today: IsoDate,
): IsoDate => {
  if (today >= reservation.checkOut) return reservation.checkOut;
  return daysBetween(reservation.checkIn, today) >= 1 ? today : addDays(reservation.checkIn, 1);
};
export const reservationGuestsSchema = z.object({
  guests: z.array(guestSchema.extend({ isHolder: z.boolean() })),
  /** Lo que envió por el check-in online y recepción aún no ha comprobado. */
  online: z.array(guestSchema.omit({ id: true, anonymized: true })).nullable(),
});
export type ReservationGuests = z.infer<typeof reservationGuestsSchema>;
