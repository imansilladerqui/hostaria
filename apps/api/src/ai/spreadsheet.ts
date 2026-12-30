import { createHash } from "node:crypto";
import {
  type ImportField,
  type ImportRow,
  type IsoDate,
  MAX_STAY_NIGHTS,
  RESERVATION_SOURCES,
  stayNights,
} from "@hostaria/shared";
import { z } from "zod";
import { parseDelimited } from "./importFiles.js";

/**
 * Leer el Excel (o CSV) del programa anterior y convertir cada fila en una reserva. Es código
 * normal, con tests: la IA solo decide qué columna es qué.
 */

export type Cell = string | number | Date | null;
/** Una tabla ya leída. `lines`: la fila del archivo de cada una, si no es la 2, 3, 4… */
export type Sheet = { headers: string[]; rows: Cell[][]; lines?: number[] };

/** CSV con comas, puntos y coma (el Excel español exporta con «;»), tabuladores y comillas. */
export const parseCsv = (text: string): string[][] =>
  parseDelimited(text.replace(/^\uFEFF/, "")).filter((cells) =>
    cells.some((cell) => cell.trim() !== ""),
  );

export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

export const text = (cell: Cell) =>
  cell === null ? "" : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell).trim();

const pad = (value: number) => String(value).padStart(2, "0");

/** Fechas de Excel (Date o número de serie) y escritas: 2027-03-10, 10/03/2027, 10-03-27, 10.03.2027. */
/**
 * En qué orden van día y mes en una columna de fechas escritas como texto: si algún valor
 * empieza por más de 12 es día/mes (Europa); si alguno tiene más de 12 en medio, mes/día
 * (programas en inglés de EE. UU.). Si no se puede saber, día/mes.
 */
export const dateOrder = (cells: Cell[]): "dmy" | "mdy" => {
  let mdy = false;
  for (const cell of cells) {
    const parts = text(cell).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (!parts) continue;
    if (Number(parts[1]) > 12) return "dmy";
    if (Number(parts[2]) > 12) mdy = true;
  }
  return mdy ? "mdy" : "dmy";
};

export const toDate = (cell: Cell, order: "dmy" | "mdy" = "dmy"): IsoDate | null => {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === "number" && cell > 20_000 && cell < 80_000) {
    // El día 0 de Excel es el 30/12/1899 (arrastra el error del año bisiesto 1900 de Lotus).
    return new Date(Date.UTC(1899, 11, 30) + cell * 86_400_000).toISOString().slice(0, 10);
  }
  const value = text(cell);
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const european = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  let year: number;
  let month: number;
  let day: number;
  if (iso) [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (european) {
    [day, month] =
      order === "mdy"
        ? [Number(european[2]), Number(european[1])]
        : [Number(european[1]), Number(european[2])];
    year = Number(european[3]);
    if (year < 100) year += 2000;
  } else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // 31/02 no existe: Date lo pasaría a marzo sin avisar.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
};

/** «1.234,56 €», «1234.5», 1234.56 → céntimos. */
export const toCents = (cell: Cell): number | null => {
  if (typeof cell === "number") return Number.isFinite(cell) ? Math.round(cell * 100) : null;
  let value = text(cell).replace(/[€\s]|eur/gi, "");
  if (!value) return null;
  const comma = value.lastIndexOf(",");
  const dot = value.lastIndexOf(".");
  if (comma > -1 && dot > -1) {
    // El separador que va último es el decimal; el otro, el de miles.
    value = comma > dot ? value.replace(/\./g, "").replace(",", ".") : value.replace(/,/g, "");
  } else if (comma > -1) value = value.replace(",", ".");
  else if (dot > -1 && /^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, "");
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
};

const toSource = (cell: Cell): ImportRow["source"] => {
  const value = fold(text(cell));
  if (!value) return "direct";
  // «web» y «ai» no vienen de un Excel: «email» contiene «ai».
  const named = RESERVATION_SOURCES.find(
    (source) => source !== "web" && source !== "ai" && value.includes(source),
  );
  if (named) return named;
  if (/directa|web|telefono|email|correo|mostrador|walk/.test(value)) return "direct";
  return "other";
};

const whole = (cell: Cell, fallback: number) => {
  const value = text(cell);
  if (!value) return fallback;
  const number = Number(value.replace(",", "."));
  return Number.isInteger(number) ? number : Number.NaN;
};

/**
 * Las columnas de nuestra plantilla (`plantilla-reservas.csv` de la web). Un archivo hecho
 * con ella se lee sin preguntar a la IA: ya sabemos qué es cada columna.
 */
const TEMPLATE_COLUMNS: Partial<Record<ImportField, string>> = {
  guestName: "Huésped",
  checkIn: "Llegada",
  checkOut: "Salida",
  roomType: "Tipo de habitación",
  adults: "Adultos",
  children: "Niños",
  totalCents: "Total",
  guestEmail: "Email",
  guestPhone: "Teléfono",
  source: "Canal",
  reference: "Localizador",
  notes: "Notas",
};

/**
 * ¿Es nuestra plantilla? Todas sus columnas, con esos nombres (sin mirar mayúsculas ni
 * tildes) y ninguna de más. Devuelve el mapeo con las cabeceras tal como vienen en el archivo.
 */
export const templateMapping = (headers: string[]) => {
  const byName = new Map(headers.map((header) => [fold(header), header]));
  if (headers.length !== Object.keys(TEMPLATE_COLUMNS).length) return null;
  const entries = Object.entries(TEMPLATE_COLUMNS).map(
    ([field, name]) => [field, byName.get(fold(name)) ?? null] as const,
  );
  if (entries.some(([, header]) => !header)) return null;
  return Object.fromEntries(entries) as Partial<Record<ImportField, string>>;
};

/**
 * Canceladas, anuladas, no-show, rechazadas: estados de una reserva que no ocupa habitación.
 * Cada PMS los escribe a su manera y en su idioma («Canceled», «Anulada», «No show»).
 */
export const isCancelled = (cell: Cell) =>
  /cancel|anulad|no[\s-]?show|no presentad|rechazad|declined|void|refused|expired|caducad/.test(
    fold(text(cell)),
  );

/** «Total», «Totales», «Suma»…: la última fila de muchos informes, que no es una reserva. */
export const isTotalRow = (row: Cell[]) => {
  const first = row.find((cell) => text(cell) !== "");
  return /^(sub)?totale?s?\b|^suma\b|^sum\b|^grand total/.test(fold(text(first ?? null)));
};

export type RoomTypeRef = { id: string; code: string; name: string };

/**
 * Convierte las filas con el mapeo de columnas. Cada fila sale lista para importar o con sus
 * problemas, en castellano, para corregirla en el Excel.
 */
export const convertRows = (
  sheet: Sheet,
  mapping: Partial<Record<ImportField, string | null>>,
  roomTypes: RoomTypeRef[],
) => {
  const column = (field: ImportField) => {
    const header = mapping[field];
    return header ? sheet.headers.indexOf(header) : -1;
  };
  const columns = Object.fromEntries(
    (Object.keys(mapping) as ImportField[]).map((field) => [field, column(field)]),
  ) as Record<ImportField, number>;
  const at = (row: Cell[], field: ImportField) => {
    const index = columns[field] ?? -1;
    return index >= 0 ? (row[index] ?? null) : null;
  };

  // Llegada y salida van en el mismo orden: se mira en las dos columnas juntas.
  const order = dateOrder(sheet.rows.flatMap((row) => [at(row, "checkIn"), at(row, "checkOut")]));
  const rows: ImportRow[] = [];
  const rejected: { line: number; problems: string[] }[] = [];
  const ignored = { cancelled: 0, totals: 0 };
  const cancelled: { reference: string; source: ImportRow["source"] }[] = [];
  const seen = new Map<string, number>();
  sheet.rows.forEach((row, index) => {
    // Fila 1 = cabeceras: la primera fila de datos es la 2, como la ve el hotel en su Excel.
    const line = sheet.lines?.[index] ?? index + 2;
    if (isTotalRow(row)) {
      ignored.totals++;
      return;
    }
    if (isCancelled(at(row, "status"))) {
      ignored.cancelled++;
      // Para el chequeo: si en el sistema sigue viva, hay que cancelarla.
      const reference = text(at(row, "reference")).slice(0, 64);
      if (reference) cancelled.push({ reference, source: toSource(at(row, "source")) });
      return;
    }
    const problems: string[] = [];
    const guestName = text(at(row, "guestName"));
    if (guestName.length < 2) problems.push("Falta el nombre del huésped");
    const checkIn = toDate(at(row, "checkIn"), order);
    const checkOut = toDate(at(row, "checkOut"), order);
    if (!checkIn) problems.push("La llegada no es una fecha");
    if (!checkOut) problems.push("La salida no es una fecha");
    if (checkIn && checkOut) {
      const nights = checkOut > checkIn ? stayNights(checkIn, checkOut).length : 0;
      if (nights < 1) problems.push("La salida tiene que ir después de la llegada");
      else if (nights > MAX_STAY_NIGHTS) problems.push(`Más de ${MAX_STAY_NIGHTS} noches`);
    }
    const typeText = fold(text(at(row, "roomType")));
    const type = roomTypes.find(
      (candidate) => fold(candidate.code) === typeText || fold(candidate.name) === typeText,
    );
    if (!type) problems.push(`No hay ningún tipo de habitación «${text(at(row, "roomType"))}»`);
    const totalCents = toCents(at(row, "totalCents"));
    if (!totalCents || totalCents <= 0) problems.push("El total no es un importe");
    const adults = whole(at(row, "adults"), 1);
    const children = whole(at(row, "children"), 0);
    if (!(adults >= 1 && adults <= 12)) problems.push("Adultos tiene que ser un número de 1 a 12");
    if (!(children >= 0 && children <= 12))
      problems.push("Niños tiene que ser un número de 0 a 12");
    const email = text(at(row, "guestEmail")).toLowerCase() || null;
    if (email && !z.email().safeParse(email).success) problems.push("El email no es válido");
    const phone = text(at(row, "guestPhone")) || null;
    if (phone && (phone.length < 6 || phone.length > 40)) problems.push("El teléfono no es válido");
    // El mismo localizador dos veces en el archivo: la segunda no es otra reserva.
    const ownReference = fold(text(at(row, "reference")));
    if (ownReference) {
      const first = seen.get(ownReference);
      if (first) problems.push(`Localizador repetido: ya está en la fila ${first}`);
      else seen.set(ownReference, line);
    }

    if (problems.length || !checkIn || !checkOut || !type || !totalCents) {
      rejected.push({ line, problems });
      return;
    }
    const source = toSource(at(row, "source"));
    // Sin localizador, una huella de la fila: importar dos veces el mismo Excel no duplica.
    const reference =
      text(at(row, "reference")).slice(0, 64) ||
      `imp-${createHash("sha256").update([guestName, checkIn, checkOut, type.code].join("|")).digest("hex").slice(0, 16)}`;
    rows.push({
      line,
      guestName: guestName.slice(0, 120),
      checkIn,
      checkOut,
      roomTypeId: type.id,
      roomTypeCode: type.code,
      roomNumber: text(at(row, "roomNumber")).slice(0, 20) || null,
      adults,
      children,
      totalCents,
      guestEmail: email,
      guestPhone: phone,
      source,
      reference,
      notes: text(at(row, "notes")).slice(0, 2000),
    });
  });
  return { rows, rejected, ignored, cancelled };
};

/**
 * Los tipos de habitación que trae el Excel, tal como los escribe el hotel, con cuántas
 * reservas tiene cada uno y el máximo de personas que se vio en una. Los que no existen aún
 * (known: false) los crea el mini formulario antes de importar.
 */
export const detectRoomTypes = (
  sheet: Sheet,
  mapping: Partial<Record<ImportField, string | null>>,
  roomTypes: RoomTypeRef[],
) => {
  const index = (field: ImportField) => {
    const header = mapping[field];
    return header ? sheet.headers.indexOf(header) : -1;
  };
  const [typeAt, adultsAt, childrenAt, roomAt, statusAt] = [
    index("roomType"),
    index("adults"),
    index("children"),
    index("roomNumber"),
    index("status"),
  ];
  const found = new Map<
    string,
    { name: string; reservations: number; maxGuests: number; numbers: Map<string, string> }
  >();
  for (const row of sheet.rows) {
    if (isTotalRow(row) || (statusAt >= 0 && isCancelled(row[statusAt] ?? null))) continue;
    const name = text(typeAt >= 0 ? (row[typeAt] ?? null) : null).slice(0, 80);
    if (!name) continue;
    const adults = whole(adultsAt >= 0 ? (row[adultsAt] ?? null) : null, 1);
    const children = whole(childrenAt >= 0 ? (row[childrenAt] ?? null) : null, 0);
    const guests = Number.isNaN(adults + children) ? 1 : adults + children;
    const entry = found.get(fold(name)) ?? {
      name,
      reservations: 0,
      maxGuests: 1,
      numbers: new Map<string, string>(),
    };
    entry.reservations++;
    const number = text(roomAt >= 0 ? (row[roomAt] ?? null) : null);
    if (number && !entry.numbers.has(fold(number)))
      entry.numbers.set(fold(number), number.slice(0, 20));
    entry.maxGuests = Math.min(12, Math.max(entry.maxGuests, guests));
    found.set(fold(name), entry);
  }
  return [...found.values()].map(({ numbers, ...entry }) => ({
    ...entry,
    roomNumbers: [...numbers.values()].sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
    known: roomTypes.some(
      (type) => fold(type.code) === fold(entry.name) || fold(type.name) === fold(entry.name),
    ),
  }));
};
