import {
  ageOn,
  DOCUMENT_REQUIRED_FROM_AGE,
  type DocumentType,
  type Guest,
  type GuestInput,
  type GuestUpdate,
  guestInputSchema,
  guestRecordProblem,
  guestUpdateSchema,
  type IsoDate,
  type Sex,
  type TravellerProblem,
  travellerProblems,
} from "@hostaria/shared";
import { type FieldErrors, parseForm } from "@/lib/form";
import type { Translate } from "@/lib/i18n";

/**
 * Lógica pura del formulario de viajeros: valores del formulario (texto) → lo que pide la
 * API (GuestInput). Sin React, para probarla con tests rápidos.
 */

export type TravellerValues = {
  firstName: string;
  lastName1: string;
  lastName2: string;
  birthDate: string;
  sex: Sex | "";
  nationality: string;
  documentType: DocumentType | "";
  documentNumber: string;
  documentSupport: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
};

export type TravellerField = keyof TravellerValues;

/** Lo que ya sabemos del titular por la reserva: nombre, email y teléfono. */
export const emptyTraveller = (
  prefill: { name?: string; email?: string | null; phone?: string | null } = {},
): TravellerValues => {
  const [firstName = "", ...rest] = (prefill.name ?? "").trim().split(/\s+/);
  return {
    firstName,
    lastName1: rest[0] ?? "",
    lastName2: rest.slice(1).join(" "),
    birthDate: "",
    sex: "",
    nationality: "ESP",
    documentType: "dni",
    documentNumber: "",
    documentSupport: "",
    email: prefill.email ?? "",
    phone: prefill.phone ?? "",
    address: "",
    city: "",
    postalCode: "",
    country: "ESP",
  };
};

const ALWAYS_REQUIRED: readonly TravellerField[] = [
  "firstName",
  "lastName1",
  "birthDate",
  "sex",
  "nationality",
  "address",
  "city",
  "postalCode",
  "country",
];

/**
 * Qué campos llevan asterisco en el check-in: las mismas reglas que comprueba la API
 * (`guestInputSchema` y `travellerProblems`). Sin fecha de nacimiento se supone un adulto.
 */
export const isRequiredAtCheckIn = (
  values: TravellerValues,
  field: TravellerField,
  today: IsoDate,
): boolean => {
  if (field === "lastName2") return values.documentType === "dni" || values.documentType === "nie";
  if (field === "documentType" || field === "documentNumber") {
    const child =
      values.birthDate !== "" && ageOn(values.birthDate, today) < DOCUMENT_REQUIRED_FROM_AGE;
    return !child || (field === "documentNumber" && values.documentType !== "");
  }
  return ALWAYS_REQUIRED.includes(field);
};

/** Lo que va vacío en el formulario llega como null a la API. */
const toInput = (values: TravellerValues) => ({
  ...values,
  lastName2: values.lastName2 || null,
  sex: values.sex || undefined,
  nationality: values.nationality.toUpperCase(),
  country: values.country.toUpperCase(),
  documentType: values.documentType || null,
  documentNumber: values.documentType ? values.documentNumber : null,
  documentSupport: values.documentSupport || null,
  email: values.email || null,
  phone: values.phone || null,
});

type TravellersParsed =
  | { ok: true; guests: GuestInput[] }
  | { ok: false; errors: FieldErrors<TravellerField>[]; problems: TravellerProblem[] };

/** Valida cada viajero y, juntos, las reglas que dependen de la reserva (edad, recuento). */
export const parseTravellers = (
  travellers: TravellerValues[],
  reservation: { adults: number; children: number },
  today: IsoDate,
  t: Translate,
): TravellersParsed => {
  const results = travellers.map((values) => parseForm(guestInputSchema, toInput(values), {}, t));
  const errors = results.map((result) => (result.ok ? {} : result.errors));
  if (!results.every((result) => result.ok)) return { ok: false, errors, problems: [] };
  const guests = results.flatMap((result) => (result.ok ? [result.data] : []));
  const problems = travellerProblems(guests, reservation, today);
  if (problems.length === 0) return { ok: true, guests };
  for (const problem of problems) {
    if (problem.code === "documentRequired")
      errors[problem.index] = {
        ...errors[problem.index],
        documentNumber: t("checkIn.documentRequired"),
      };
    if (problem.code === "secondSurnameRequired")
      errors[problem.index] = {
        ...errors[problem.index],
        lastName2: t("checkIn.secondSurnameRequired"),
      };
  }
  return { ok: false, errors, problems };
};

/** Una ficha (o lo que envió el huésped) → los valores del formulario: lo que falta va vacío. */
export const fromGuest = (
  guest: Omit<Guest, "id" | "anonymized"> & Partial<Pick<Guest, "id" | "anonymized">>,
): TravellerValues => ({
  firstName: guest.firstName,
  lastName1: guest.lastName1,
  lastName2: guest.lastName2 ?? "",
  birthDate: guest.birthDate ?? "",
  sex: guest.sex ?? "",
  nationality: guest.nationality ?? "",
  documentType: guest.documentType ?? "",
  documentNumber: guest.documentNumber ?? "",
  documentSupport: guest.documentSupport ?? "",
  email: guest.email ?? "",
  phone: guest.phone ?? "",
  address: guest.address ?? "",
  city: guest.city ?? "",
  postalCode: guest.postalCode ?? "",
  country: guest.country ?? "",
});

/**
 * Editar una ficha: a diferencia del check-in, casi todo puede quedar vacío (una reserva
 * importada solo trae el nombre). Lo vacío se manda como null; el documento, completo o nada.
 */
export const parseGuestEdit = (
  values: TravellerValues,
  t: Translate,
): { ok: true; data: GuestUpdate } | { ok: false; errors: FieldErrors<TravellerField> } => {
  const empty = (value: string) => value.trim() || null;
  const parsed = parseForm(
    guestUpdateSchema,
    {
      firstName: values.firstName,
      lastName1: values.lastName1,
      lastName2: empty(values.lastName2),
      birthDate: empty(values.birthDate),
      sex: values.sex || null,
      nationality: empty(values.nationality)?.toUpperCase() ?? null,
      documentType: values.documentType || null,
      documentNumber: values.documentType ? empty(values.documentNumber) : null,
      documentSupport: empty(values.documentSupport),
      email: empty(values.email),
      phone: empty(values.phone),
      address: empty(values.address),
      city: empty(values.city),
      postalCode: empty(values.postalCode),
      country: empty(values.country)?.toUpperCase() ?? null,
    },
    {},
    t,
  );
  if (!parsed.ok) return parsed;
  const problem = guestRecordProblem({
    documentType: parsed.data.documentType ?? null,
    documentNumber: parsed.data.documentNumber ?? null,
  });
  return problem ? { ok: false, errors: { documentNumber: t(`validation.${problem}`) } } : parsed;
};
