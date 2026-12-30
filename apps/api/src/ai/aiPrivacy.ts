import { fold } from "./spreadsheet.js";

/**
 * Los datos personales no salen hacia la IA. Cada dato se cambia por una etiqueta («[nombre_1]»,
 * «[email_1]») antes de enviar, y al volver se pone el de verdad: en la respuesta, en lo que la
 * IA consulta y en los cambios que propone. La lista vive lo que dura la pregunta.
 */
type Kind = "nombre" | "email" | "telefono" | "documento" | "cuenta" | "tarjeta" | "dato";

/** Los campos de la API que son datos de una persona, por su nombre. */
const FIELDS: Record<string, Kind> = {
  guestName: "nombre",
  firstName: "nombre",
  lastName: "nombre",
  lastName1: "nombre",
  lastName2: "nombre",
  actorName: "nombre",
  documentNumber: "documento",
  documentSupport: "documento",
  taxId: "documento",
  address: "dato",
  birthDate: "dato",
  postalCode: "dato",
  email: "email",
  guestEmail: "email",
  actorEmail: "email",
  phone: "telefono",
  guestPhone: "telefono",
};
/** `name` es de una persona solo si va con sus datos; si no, es un tipo de habitación o un plan. */
const PERSON_HINTS = ["email", "phone", "taxId", "documentNumber"];

const luhn = (digits: string) => {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
};

/** Lo que se reconoce por su forma en un texto libre. El orden importa: lo más largo, antes. */
const PATTERNS: { kind: Kind; pattern: RegExp; valid?: (found: string) => boolean }[] = [
  { kind: "email", pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { kind: "cuenta", pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g },
  {
    kind: "tarjeta",
    pattern: /(?<![\w-])\d(?:[ -]?\d){12,18}(?![\w-])/g,
    valid: (found) => luhn(found.replace(/\D/g, "")),
  },
  // DNI, NIE y pasaporte español.
  {
    kind: "documento",
    pattern: /(?<![\w-])(?:\d{8}[ -]?[A-Z]|[XYZ][ -]?\d{7}[ -]?[A-Z]|[A-Z]{3}\d{6})(?![\w-])/gi,
  },
  { kind: "telefono", pattern: /(?<![\w-])\+\d{1,3}(?:[ .-]?\d){7,12}(?![\w-])/g },
  { kind: "telefono", pattern: /(?<![\w-])[6-9]\d{2}(?:[ .-]?\d{3}){2}(?![\w-])/g },
  { kind: "telefono", pattern: /(?<![\w-])[6-9]\d{2}(?:[ .-]?\d{2}){3}(?![\w-])/g },
];

const LABEL = /\[?\b(nombre|email|telefono|documento|cuenta|tarjeta|dato)_(\d+)\b\]?/g;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class PersonalData {
  private readonly labels = new Map<string, string>();
  private readonly values = new Map<string, string>();
  private readonly counts = new Map<Kind, number>();
  /** Nombres completos ya vistos: también se tapan si salen dentro de una nota. */
  private readonly names = new Set<string>();

  /** `names`: los huéspedes del hotel que salen en el texto (los busca quien llama). */
  constructor(names: string[] = []) {
    for (const name of names) this.addName(name);
  }

  private addName(name: string) {
    // Un nombre suelto («Mar», «Reyes») taparía palabras normales: solo nombre y apellido.
    if (/\S\s+\S/.test(name.trim())) this.names.add(name.trim());
  }

  private label(kind: Kind, value: string) {
    const key = `${kind}:${value.toLocaleLowerCase("es")}`;
    const known = this.labels.get(key);
    if (known) return known;
    const next = (this.counts.get(kind) ?? 0) + 1;
    this.counts.set(kind, next);
    const label = `[${kind}_${next}]`;
    this.labels.set(key, label);
    this.values.set(label, value);
    return label;
  }

  hideText(text: string): string {
    let hidden = text;
    for (const { kind, pattern, valid } of PATTERNS) {
      hidden = hidden.replace(pattern, (found) =>
        valid && !valid(found) ? found : this.label(kind, found),
      );
    }
    for (const name of [...this.names].sort((a, b) => b.length - a.length)) {
      const pattern = new RegExp(`(?<![\\p{L}\\d])${escapeRegExp(name)}(?![\\p{L}\\d])`, "giu");
      hidden = hidden.replace(pattern, (found) => this.label("nombre", found));
    }
    return hidden;
  }

  /** Un dato de la API: los campos personales, enteros; el resto de textos, por su forma. */
  hide(value: unknown): unknown {
    // Primero los nombres de todo el dato: una nota puede ir antes que el campo con el nombre.
    this.collect(value);
    return this.walk(value);
  }

  private kindOf(key: string, record: Record<string, unknown>): Kind | null {
    if (Object.hasOwn(FIELDS, key)) return FIELDS[key] ?? null;
    if (key !== "name" || "legalName" in record) return null;
    return PERSON_HINTS.some((hint) => hint in record) ? "nombre" : null;
  }

  private collect(value: unknown): void {
    if (Array.isArray(value)) {
      for (const item of value) this.collect(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    for (const [key, item] of Object.entries(record)) {
      if (typeof item !== "string") this.collect(item);
      else if (this.kindOf(key, record) === "nombre") this.addName(item);
    }
    const full = [record.firstName, record.lastName1, record.lastName2].filter(
      (part): part is string => typeof part === "string" && part !== "",
    );
    this.addName(full.join(" "));
    this.addName(full.slice(0, 2).join(" "));
  }

  private walk(value: unknown): unknown {
    if (typeof value === "string") return this.hideText(value);
    if (Array.isArray(value)) return value.map((item) => this.walk(item));
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(record).map(([key, item]) => {
        const kind = typeof item === "string" && item ? this.kindOf(key, record) : null;
        return [key, kind ? this.label(kind, item as string) : this.walk(item)];
      }),
    );
  }

  showText(text: string): string {
    return text.replace(LABEL, (found, kind, number) => {
      return this.values.get(`[${kind}_${number}]`) ?? found;
    });
  }

  /** Lo contrario de `hide`, para lo que la IA consulta o propone. */
  show<T>(value: T): T {
    if (typeof value === "string") return this.showText(value) as T;
    if (Array.isArray(value)) return value.map((item) => this.show(item)) as T;
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, this.show(item)]),
    ) as T;
  }
}

// ─── Importar: la muestra de cada archivo ────────────────────────────────────

const PERSONAL_HEADER =
  /nombre|apellid|huesped|cliente|titular|viajero|pasajero|contacto|guest|customer|holder|name|mail|correo|telef|movil|phone|direcc|domicil|address|document|dni|nie\b|pasaport|passport|nif|tax|nacim|birth|nota|observ|coment|note|comment|remark/;

/** «Ana García» → «Aaa Aaaaaa»: se ve que es un nombre, pero no de quién. */
const shape = (text: string) =>
  text
    .replace(/\p{Lu}/gu, "A")
    .replace(/\p{Ll}/gu, "a")
    .replace(/\d/g, "0");

/**
 * Las filas de muestra para reconocer las columnas, sin datos de nadie. Se enseña el valor solo si
 * la columna no es personal por su nombre y además es una fecha, un número o algo que se repite en
 * la columna (tipos, canales, estados). Lo demás va con su forma.
 */
export const anonymousSample = (headers: string[], rows: string[][], size: number) => {
  const columns = headers.map((header, index) => {
    const values = rows.map((row) => row[index] ?? "").filter(Boolean);
    const repeated = new Set(values).size <= values.length / 2;
    return { personal: PERSONAL_HEADER.test(fold(header)), repeated };
  });
  const privacy = new PersonalData();
  return rows.slice(0, size).map((row) =>
    row.map((cell, index) => {
      const column = columns[index];
      if (!column || column.personal) return shape(cell);
      const plain = !/\p{L}/u.test(cell) || column.repeated;
      return plain ? privacy.hideText(cell) : shape(cell);
    }),
  );
};
