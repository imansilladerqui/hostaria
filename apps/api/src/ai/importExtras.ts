import {
  type GuestImportField,
  type ImportGuest,
  type ImportRow,
  normalizeDocument,
  type RoomImportField,
} from "@hostaria/shared";
import { z } from "zod";
import type { Table } from "./importFiles.js";
import { type Cell, fold, text, toDate } from "./spreadsheet.js";

/**
 * Lo que llega en otros archivos (o pestañas) del mismo PMS: los huéspedes con sus datos del
 * parte, y la lista de habitaciones. Código normal, con tests: la IA solo dijo qué columna
 * es qué. Lo que no se entiende se deja en blanco y se completa en el check-in.
 */

/** Los países que más se ven, como los escriben los PMS: nombre, código de 2 o de 3 letras. */
const COUNTRIES: Record<string, string> = {
  es: "ESP",
  espana: "ESP",
  spain: "ESP",
  espanola: "ESP",
  espanol: "ESP",
  spanish: "ESP",
  fr: "FRA",
  francia: "FRA",
  france: "FRA",
  french: "FRA",
  de: "DEU",
  alemania: "DEU",
  germany: "DEU",
  deutschland: "DEU",
  german: "DEU",
  gb: "GBR",
  uk: "GBR",
  "reino unido": "GBR",
  "united kingdom": "GBR",
  british: "GBR",
  it: "ITA",
  italia: "ITA",
  italy: "ITA",
  italian: "ITA",
  pt: "PRT",
  portugal: "PRT",
  portuguese: "PRT",
  us: "USA",
  usa: "USA",
  "estados unidos": "USA",
  "united states": "USA",
  american: "USA",
  nl: "NLD",
  "paises bajos": "NLD",
  holanda: "NLD",
  netherlands: "NLD",
  dutch: "NLD",
  be: "BEL",
  belgica: "BEL",
  belgium: "BEL",
  ie: "IRL",
  irlanda: "IRL",
  ireland: "IRL",
  ch: "CHE",
  suiza: "CHE",
  switzerland: "CHE",
  at: "AUT",
  austria: "AUT",
  se: "SWE",
  suecia: "SWE",
  sweden: "SWE",
  no: "NOR",
  noruega: "NOR",
  norway: "NOR",
  dk: "DNK",
  dinamarca: "DNK",
  denmark: "DNK",
  pl: "POL",
  polonia: "POL",
  poland: "POL",
  ar: "ARG",
  argentina: "ARG",
  mx: "MEX",
  mexico: "MEX",
  co: "COL",
  colombia: "COL",
  cl: "CHL",
  chile: "CHL",
  br: "BRA",
  brasil: "BRA",
  brazil: "BRA",
  ma: "MAR",
  marruecos: "MAR",
  morocco: "MAR",
  cn: "CHN",
  china: "CHN",
  jp: "JPN",
  japon: "JPN",
  japan: "JPN",
};

/** «España», «ES», «ESP», «Spain» → ESP. Uno de 3 letras se da por bueno; lo demás, null. */
export const toCountry = (cell: Cell) => {
  const value = fold(text(cell)).replace(/\./g, "");
  if (!value) return null;
  if (COUNTRIES[value]) return COUNTRIES[value] ?? null;
  return /^[a-z]{3}$/.test(value) ? value.toUpperCase() : null;
};

/** «DNI», «Pasaporte», «Passport», «NIE»… Si no viene, se deduce del número. */
export const toDocumentType = (cell: Cell, number: string | null) => {
  const value = fold(text(cell));
  if (/dni|nif|documento nacional/.test(value)) return "dni" as const;
  if (/nie|extranjero/.test(value)) return "nie" as const;
  if (/pasaporte|passport/.test(value)) return "passport" as const;
  if (value) return "other" as const;
  if (!number) return null;
  if (/^\d{8}[A-Z]$/.test(number)) return "dni" as const;
  if (/^[XYZ]\d{7}[A-Z]$/.test(number)) return "nie" as const;
  return null;
};

/** «Mujer», «F», «Hombre», «H», «male»… Una «M» sola es ambigua (mujer o male): se deja en blanco. */
export const toSex = (cell: Cell) => {
  const value = fold(text(cell));
  if (!value || value === "m") return null;
  if (/^(f|mujer|fem|female|woman)/.test(value)) return "female" as const;
  if (/^(h|hombre|v|varon|masc|male|man)/.test(value)) return "male" as const;
  return "other" as const;
};

const optional = (cell: Cell, max: number) => text(cell).slice(0, max) || null;

/** Una persona de la pestaña de huéspedes, con lo que la junta a su reserva. */
type GuestEntry = { reference: string; email: string; name: string; guest: ImportGuest };

export const readGuests = (
  table: Table,
  mapping: Partial<Record<GuestImportField, string | null>>,
): GuestEntry[] => {
  const at = (row: Cell[], field: GuestImportField) => {
    const header = mapping[field];
    const index = header ? table.headers.indexOf(header) : -1;
    return index >= 0 ? (row[index] ?? null) : null;
  };
  return table.rows.map((row) => {
    const documentNumber = text(at(row, "documentNumber"))
      ? normalizeDocument(text(at(row, "documentNumber"))).slice(0, 20)
      : null;
    const documentType = toDocumentType(at(row, "documentType"), documentNumber);
    const email = text(at(row, "email")).toLowerCase();
    const name =
      text(at(row, "guestName")) ||
      [text(at(row, "firstName")), text(at(row, "lastName"))].filter(Boolean).join(" ");
    return {
      reference: fold(text(at(row, "reference"))),
      email: z.email().safeParse(email).success ? email : "",
      name: fold(name),
      guest: {
        email: z.email().safeParse(email).success ? email : null,
        phone: optional(at(row, "phone"), 40),
        documentType: documentNumber ? documentType : null,
        documentNumber: documentType ? documentNumber : null,
        nationality: toCountry(at(row, "nationality")),
        birthDate: toDate(at(row, "birthDate")),
        sex: toSex(at(row, "sex")),
        address: optional(at(row, "address"), 160),
        city: optional(at(row, "city"), 80),
        postalCode: optional(at(row, "postalCode"), 12),
        country: toCountry(at(row, "country")),
      },
    };
  });
};

/**
 * Cada reserva con su titular de la pestaña de huéspedes: por localizador; si no hay, por
 * email; y si tampoco, por el nombre. Con varios viajeros en la misma reserva, el primero.
 */
export const attachGuests = (rows: ImportRow[], entries: GuestEntry[]) => {
  const first = <K extends "reference" | "email" | "name">(key: K) => {
    const map = new Map<string, GuestEntry>();
    for (const entry of entries) if (entry[key] && !map.has(entry[key])) map.set(entry[key], entry);
    return map;
  };
  const [byReference, byEmail, byName] = [first("reference"), first("email"), first("name")];
  let matched = 0;
  const result = rows.map((row) => {
    const entry =
      byReference.get(fold(row.reference)) ??
      (row.guestEmail ? byEmail.get(row.guestEmail.toLowerCase()) : undefined) ??
      byName.get(fold(row.guestName));
    if (!entry) return row;
    matched++;
    return {
      ...row,
      guestEmail: row.guestEmail ?? entry.guest.email,
      guestPhone: row.guestPhone ?? entry.guest.phone,
      guest: entry.guest,
    };
  });
  return { rows: result, matched };
};

/** La pestaña de habitaciones: número y tipo de cada una. Sin número, no cuenta. */
export const readRooms = (
  table: Table,
  mapping: Partial<Record<RoomImportField, string | null>>,
) => {
  const column = (field: RoomImportField) => {
    const header = mapping[field];
    return header ? table.headers.indexOf(header) : -1;
  };
  const [numberAt, typeAt] = [column("number"), column("roomType")];
  return table.rows
    .map((row) => ({
      number: text(numberAt >= 0 ? (row[numberAt] ?? null) : null).slice(0, 20),
      type: text(typeAt >= 0 ? (row[typeAt] ?? null) : null).slice(0, 80),
    }))
    .filter((room) => room.number && room.type);
};

type FoundType = {
  name: string;
  known: boolean;
  reservations: number;
  maxGuests: number;
  roomNumbers: string[];
};

/**
 * Junta la lista de habitaciones con los tipos que salieron de las reservas: suma los números
 * que faltaban, y añade los tipos que existen aunque no tengan reservas en el archivo.
 */
export const mergeRooms = (
  found: FoundType[],
  rooms: { number: string; type: string }[],
  isKnown: (name: string) => boolean,
): FoundType[] => {
  const byName = new Map(found.map((type) => [fold(type.name), { ...type }]));
  for (const room of rooms) {
    const key = fold(room.type);
    const type = byName.get(key) ?? {
      name: room.type,
      known: isKnown(room.type),
      reservations: 0,
      maxGuests: 2,
      roomNumbers: [],
    };
    if (!type.roomNumbers.some((number) => fold(number) === fold(room.number)))
      type.roomNumbers = [...type.roomNumbers, room.number];
    byName.set(key, type);
  }
  return [...byName.values()].map((type) => ({
    ...type,
    roomNumbers: [...type.roomNumbers].sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
  }));
};
