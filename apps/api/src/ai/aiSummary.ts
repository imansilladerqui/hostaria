import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { ratePlans, rooms, roomTypes } from "../db/schema.js";

/**
 * El resumen de una propuesta lo lee recepción, no un programador: «Precio: 120,00 €», no
 * «priceCents: 12000». Aquí, el nombre en castellano de cada campo que puede cambiar una
 * operación y cómo se lee su valor. El test del catálogo obliga a que todo campo tenga nombre.
 */
export const FIELD_LABELS: Record<string, string> = {
  active: "Activo",
  address: "Dirección",
  adults: "Adultos",
  amountCents: "Importe",
  announcement: "Aviso",
  apiKey: "Clave",
  baseOccupancy: "Ocupación base",
  birthDate: "Fecha de nacimiento",
  cancellationPolicyId: "Política de cancelación",
  checkIn: "Entrada",
  checkOut: "Salida",
  children: "Niños",
  city: "Ciudad",
  code: "Código",
  confirmName: "Nombre para confirmar",
  country: "País",
  description: "Descripción",
  documentNumber: "Número de documento",
  documentSupport: "Número de soporte",
  documentType: "Tipo de documento",
  email: "Correo",
  establishmentCode: "Código de establecimiento",
  externalRef: "Referencia externa",
  firstName: "Nombre",
  floor: "Planta",
  aiDailyQuestions: "Preguntas a la IA por persona y día",
  aiDailyReviews: "Revisiones de la IA por hotel y día",
  aiMonthlyCents: "Gasto de IA por hotel y mes (céntimos de dólar)",
  freeCancellationDays: "Días de cancelación gratis",
  from: "Desde",
  guestEmail: "Correo del huésped",
  guestName: "Huésped",
  guestPhone: "Teléfono del huésped",
  guests: "Huéspedes",
  hotelId: "Hotel",
  hotelName: "Nombre del hotel",
  invitationTtlDays: "Validez de la invitación (días)",
  inviteMessage: "Mensaje de la invitación",
  jobTitle: "Cargo",
  kind: "Tipo",
  lastName: "Apellidos",
  key: "Clave del texto",
  lastName1: "Primer apellido",
  lastName2: "Segundo apellido",
  legalName: "Razón social",
  locale: "Idioma",
  lostWebhook: "Aviso perdido",
  mailFromName: "Remitente de los correos",
  maxOccupancy: "Ocupación máxima",
  mealPlan: "Régimen",
  minStay: "Estancia mínima",
  name: "Nombre",
  nationality: "Nacionalidad",
  note: "Nota",
  notify: "Avisar por correo",
  notes: "Notas",
  number: "Número",
  numbers: "Números de habitación",
  ota: "Portal",
  password: "Contraseña",
  penalty: "Penalización",
  phone: "Teléfono",
  postalCode: "Código postal",
  priceCents: "Precio",
  propertyId: "Propiedad",
  ratePlanId: "Plan de tarifa",
  reason: "Motivo",
  recipient: "Destinatario",
  role: "Rol",
  roomId: "Habitación",
  roomTypeId: "Tipo de habitación",
  roomTypeIds: "Tipos de habitación",
  rooms: "Habitaciones",
  sex: "Sexo",
  sortOrder: "Orden",
  source: "Origen",
  taxId: "NIF",
  text: "Texto",
  to: "Hasta",
  types: "Tipos",
  username: "Usuario",
  weekdays: "Días de la semana",
};

/** Valores que son códigos internos («half_board») y se leen de otra manera («Media pensión»). */
const VALUE_LABELS: Record<string, Record<string, string>> = {
  role: { owner: "Dirección", reception: "Recepción", housekeeping: "Pisos" },
  mealPlan: {
    room_only: "Solo alojamiento",
    breakfast: "Desayuno",
    half_board: "Media pensión",
    full_board: "Pensión completa",
  },
  source: {
    direct: "Directa",
    booking: "Booking",
    expedia: "Expedia",
    airbnb: "Airbnb",
    other: "Otro",
  },
  kind: {
    simplified: "Simplificada",
    complete: "Completa",
    rectifying: "Rectificativa",
  },
  sex: { female: "Mujer", male: "Hombre", other: "Otro" },
  documentType: { dni: "DNI", nie: "NIE", passport: "Pasaporte", other: "Otro" },
};

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 80;

const euros = (cents: number) =>
  `${(cents / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const spanishDate = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};

/** El nombre legible de un campo; sin entrada en la tabla, el propio nombre (mejor que nada). */
const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key;

/** Los ids que la persona reconoce por su nombre: tipo, habitación y plan. */
const names = async (db: Database, hotelId: string | null, ids: string[]) => {
  const found = new Map<string, string>();
  if (!ids.length) return found;
  const sameHotel = <T extends { hotelId: unknown }>(table: T) =>
    hotelId ? eq(table.hotelId as never, hotelId) : undefined;
  const [types, roomRows, plans] = await Promise.all([
    db
      .select({ id: roomTypes.id, name: roomTypes.name })
      .from(roomTypes)
      .where(and(inArray(roomTypes.id, ids), sameHotel(roomTypes))),
    db
      .select({ id: rooms.id, name: rooms.number })
      .from(rooms)
      .where(and(inArray(rooms.id, ids), sameHotel(rooms))),
    db
      .select({ id: ratePlans.id, name: ratePlans.name })
      .from(ratePlans)
      .where(and(inArray(ratePlans.id, ids), sameHotel(ratePlans))),
  ]);
  for (const row of types) found.set(row.id, row.name);
  for (const row of roomRows) found.set(row.id, `la ${row.name}`);
  for (const row of plans) found.set(row.id, row.name);
  return found;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const collectIds = (value: unknown, into: string[]) => {
  if (typeof value === "string" && UUID.test(value)) into.push(value);
  else if (Array.isArray(value)) for (const item of value) collectIds(item, into);
  else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectIds(item, into);
  }
  return into;
};

const describe = (key: string, value: unknown, known: Map<string, string>): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "sí" : "no";
  if (typeof value === "number") {
    if (/cents$/i.test(key)) return euros(value);
    if (key === "minStay") return `${value} ${value === 1 ? "noche" : "noches"}`;
    return value.toLocaleString("es-ES");
  }
  if (typeof value === "string") {
    const label = VALUE_LABELS[key]?.[value];
    if (label) return label;
    if (UUID.test(value)) return known.get(value) ?? "(sin nombre)";
    if (ISO_DATE.test(value)) return spanishDate(value);
    return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT - 1)}…` : value;
  }
  if (Array.isArray(value)) {
    if (key === "weekdays") {
      return value.map((day) => WEEKDAYS[Number(day)] ?? String(day)).join(", ");
    }
    // Una lista de fichas (huéspedes, habitaciones): cuántas, no cada campo de cada una.
    if (value.some((item) => item && typeof item === "object")) return String(value.length);
    return value.map((item) => describe(key, item, known)).join(", ");
  }
  return Object.entries(value as Record<string, unknown>)
    .map(([inner, item]) => `${fieldLabel(inner)} ${describe(inner, item, known)}`)
    .join(", ");
};

/**
 * Los detalles de una propuesta, en castellano: «Tipo de habitación: Doble · Precio: 120,00 €».
 * Los ids se convierten en el nombre que ve la persona, buscándolos en el propio hotel.
 */
export const describeFields = async (
  db: Database,
  hotelId: string | null,
  fields: Record<string, unknown>,
) => {
  const known = await names(db, hotelId, collectIds(fields, []));
  return Object.entries(fields).map(
    ([key, value]) => `${fieldLabel(key)}: ${describe(key, value, known)}`,
  );
};
