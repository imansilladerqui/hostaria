import type { KINDS } from "./schema.js";

export type Kind = (typeof KINDS)[number];
/** Field of ours → column of the file. */
export type Mapping = Record<string, string>;

export const FIELDS: Record<Kind, { required: string[]; optional: string[] }> = {
  rooms: { required: ["number", "category"], optional: ["price", "floor"] },
  guests: { required: ["name"], optional: ["email", "phone", "country", "document"] },
  bookings: {
    required: ["name", "room", "checkIn", "checkOut"],
    optional: ["price", "email", "phone", "country", "document"],
  },
};

/** Words other systems use in their headers, in English and Spanish. */
const HEADERS: Record<string, string[]> = {
  number: ["number", "room", "room number", "habitacion", "numero"],
  category: ["category", "type", "room type", "categoria", "tipo"],
  price: ["price", "rate", "price per night", "precio", "tarifa"],
  floor: ["floor", "planta", "piso"],
  name: ["name", "guest", "guest name", "nombre", "huesped", "cliente"],
  email: ["email", "e-mail", "mail", "correo"],
  phone: ["phone", "telephone", "mobile", "telefono", "movil"],
  country: ["country", "nationality", "pais"],
  document: ["document", "passport", "id", "dni", "documento", "pasaporte"],
  room: ["room", "room number", "habitacion"],
  checkIn: ["check-in", "checkin", "check in", "arrival", "from", "entrada", "llegada"],
  checkOut: ["check-out", "checkout", "check out", "departure", "to", "salida"],
};

const plain = (header: string) =>
  header.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Without a model: what the headers say on their own. */
export const byNames = (columns: string[]): { kind: Kind; mapping: Mapping } => {
  const guess = (kind: Kind) => {
    const { required, optional } = FIELDS[kind];
    const mapping: Mapping = {};
    for (const field of [...required, ...optional]) {
      const column = columns.find((each) => HEADERS[field]?.includes(plain(each)));
      if (column) mapping[field] = column;
    }
    const found = required.filter((field) => mapping[field]).length;
    return { kind, mapping, score: found / required.length };
  };
  // Bookings first: they hold all a guest list does, and more.
  const best = (["bookings", "rooms", "guests"] as const)
    .map(guess)
    .reduce((first, next) => (next.score > first.score ? next : first));
  return { kind: best.kind, mapping: best.mapping };
};

/** What a value looks like, without what it says: the model never reads the guests' data. */
export const shapeOf = (value: string) =>
  value
    .slice(0, 40)
    .replace(/\p{Lu}/gu, "A")
    .replace(/\p{Ll}/gu, "a")
    .replace(/\d/g, "9");

/** Only columns the file has, and fields the kind has: what a model says is not trusted. */
export const checked = (kind: Kind, mapping: Mapping, columns: string[]): Mapping => {
  const fields = [...FIELDS[kind].required, ...FIELDS[kind].optional];
  return Object.fromEntries(
    Object.entries(mapping).filter(
      ([field, column]) => fields.includes(field) && columns.includes(column),
    ),
  );
};
