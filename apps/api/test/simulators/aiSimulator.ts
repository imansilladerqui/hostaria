import {
  addDays,
  type DraftPurpose,
  GUEST_IMPORT_FIELDS,
  type GuestImportField,
  IMPORT_FIELDS,
  type ImportField,
  type IsoDate,
  REQUIRED_IMPORT_FIELDS,
  ROOM_IMPORT_FIELDS,
  type RoomImportField,
} from "@hostaria/shared";
import type {
  AiClient,
  AiContext,
  ColumnsAnswer,
  DraftFacts,
  HotelFacts,
  SheetSummary,
} from "../../src/ai/aiClient.js";
import { fold } from "../../src/ai/spreadsheet.js";

/**
 * Solo para los tests: una IA que contesta sin llamar a ningún proveedor. Entiende unas pocas
 * frases y redacta con plantillas, para probar todo lo que hace
 * hostar.ia alrededor de la IA (propuestas, confirmaciones, permisos) sin gastar en tokens.
 * La app no la conoce: los tests la ponen en lugar del cliente real (ver `testApp.ts`).
 */

/**
 * El simulador también sabe pedir operaciones del catálogo, como hará un modelo real: «emite la
 * factura de la R-0412» se convierte en la ruta de facturas de esa reserva.
 */
const understandOperation = (sentence: string) => {
  const code = sentence.match(/R-\d{4,}/i)?.[0]?.toUpperCase();
  if (!code) return null;
  if (/factura/i.test(sentence) && /(emit|hac|genera|confirm)/i.test(sentence)) {
    return {
      tool: "propose_operation",
      input: {
        operation: "POST /api/reservations/{id}/invoices",
        params: { id: code },
        body: { kind: "simplified" },
      },
    };
  }
  if (/check-?out|salida/i.test(sentence) && /(haz|registra|marca)/i.test(sentence)) {
    return {
      tool: "propose_operation",
      input: { operation: "POST /api/reservations/{id}/check-out", params: { id: code } },
    };
  }
  return null;
};

/**
 * Cómo se suelen llamar las columnas en los Excel de los hoteles (y en nuestra plantilla).
 */
const SYNONYMS: Record<ImportField, string[]> = {
  guestName: ["huesped", "cliente", "nombre", "titular", "guest", "customer", "name"],
  checkIn: ["llegada", "entrada", "check-in", "checkin", "check in", "arrival", "desde"],
  checkOut: ["salida", "check-out", "checkout", "check out", "departure", "hasta"],
  roomType: ["tipo", "habitacion", "room type", "categoria", "category", "room"],
  roomNumber: ["habitacion", "numero de hab", "room number", "space", "room", "hab"],
  adults: ["adultos", "adults", "pax"],
  children: ["ninos", "children", "menores"],
  totalCents: ["total", "importe", "precio", "amount", "price"],
  guestEmail: ["email", "correo", "e-mail", "mail"],
  guestPhone: ["telefono", "phone", "movil", "tel"],
  source: ["canal", "origen", "source", "channel", "portal"],
  status: ["estado", "status", "state", "situacion"],
  reference: ["localizador", "referencia", "reserva", "booking id", "id", "ref"],
  notes: ["notas", "observaciones", "comentarios", "notes"],
};

/** Y en las pestañas de huéspedes y de habitaciones de otros archivos del mismo PMS. */
const GUEST_SYNONYMS: Record<GuestImportField, string[]> = {
  reference: ["localizador", "reserva", "booking", "ref"],
  guestName: ["nombre completo", "full name"],
  firstName: ["nombre", "first name"],
  lastName: ["apellido", "last name", "surname"],
  email: ["email", "correo", "mail"],
  phone: ["telefono", "phone", "movil"],
  documentType: ["tipo de documento", "tipo doc", "document type"],
  documentNumber: ["documento", "dni", "pasaporte", "document", "passport", "id number"],
  nationality: ["nacionalidad", "nationality"],
  birthDate: ["nacimiento", "birth"],
  sex: ["sexo", "genero", "sex", "gender"],
  address: ["direccion", "domicilio", "address"],
  city: ["ciudad", "localidad", "poblacion", "city"],
  postalCode: ["postal", "cp", "zip"],
  country: ["pais", "country"],
};
const ROOM_SYNONYMS: Record<RoomImportField, string[]> = {
  number: ["numero", "habitacion", "room", "number"],
  roomType: ["tipo", "categoria", "type", "category"],
  floor: ["planta", "piso", "floor"],
};

/**
 * Empareja columnas por nombre: cada campo se queda con la primera cabecera que contiene
 * uno de sus nombres conocidos, y ninguna cabecera se usa dos veces.
 */
const mapByTemplate = <F extends string>(
  headers: string[],
  fields: readonly F[],
  synonyms: Record<F, string[]> = SYNONYMS as Record<F, string[]>,
) => {
  const used = new Set<string>();
  const mapping: Partial<Record<F, string | null>> = {};
  for (const field of fields) {
    const header = headers.find(
      (candidate) =>
        !used.has(candidate) &&
        synonyms[field].some((synonym) => fold(candidate).includes(synonym)),
    );
    if (header) used.add(header);
    mapping[field] = header ?? null;
  }
  return mapping;
};

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const pad = (value: number) => String(value).padStart(2, "0");

/** La próxima fecha con ese día y mes (o la de ese año, si viene). */
const resolveDate = (today: IsoDate, day: number, month: number, year?: number): IsoDate => {
  const current = Number(today.slice(0, 4));
  const candidate = `${year ?? current}-${pad(month)}-${pad(day)}`;
  if (year || candidate >= today) return candidate;
  return `${current + 1}-${pad(month)}-${pad(day)}`;
};

/**
 * Fechas en el orden en que aparecen: «28/12», «28/12/2026», «28 de diciembre», y también
 * «del 24 al 26 de diciembre», donde el primer día toma el mes del segundo.
 */
const findDates = (text: string, today: IsoDate): IsoDate[] => {
  const found: { index: number; date: IsoDate }[] = [];
  for (const match of text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g)) {
    const [, day, month, year] = match;
    found.push({
      index: match.index ?? 0,
      date: resolveDate(today, Number(day), Number(month), year ? Number(year) : undefined),
    });
  }
  const months = MONTHS.join("|");
  const pattern = new RegExp(
    `\\b(?:del?\\s+)?(\\d{1,2})(?:\\s+(?:al?|y)\\s+(?:el\\s+)?(\\d{1,2}))?\\s+de\\s+(${months})(?:\\s+de\\s+(\\d{4}))?`,
    "gi",
  );
  for (const match of text.matchAll(pattern)) {
    const [, first, second, monthName, year] = match;
    const month = MONTHS.indexOf((monthName ?? "").toLowerCase()) + 1;
    const y = year ? Number(year) : undefined;
    found.push({ index: match.index ?? 0, date: resolveDate(today, Number(first), month, y) });
    if (second) {
      found.push({
        index: (match.index ?? 0) + 1,
        date: resolveDate(today, Number(second), month, y),
      });
    }
  }
  return found.sort((a, b) => a.index - b.index).map((item) => item.date);
};

const reservationIn = (text: string) => {
  const match = text.match(/\bR-?\s?(\d{1,5})\b/i);
  return match ? `R-${(match[1] ?? "").padStart(4, "0")}` : null;
};

const amountIn = (text: string) => {
  const match = text.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?\b|eur\b)/i);
  return match ? Math.round(Number((match[1] ?? "").replace(",", ".")) * 100) : null;
};

const wordIn = (text: string, words: string[]) =>
  words.find((word) => new RegExp(`\\b${word}\\b`, "i").test(text)) ?? null;

/** Una frase → una llamada, o nada si no la entiende. */
const understand = (sentence: string, context: AiContext) => {
  const code = reservationIn(sentence);
  const dates = findDates(sentence, context.today);
  const amount = amountIn(sentence);

  if (amount !== null || /\bprecio\b/i.test(sentence)) {
    const roomType = wordIn(
      sentence,
      context.roomTypes.map((type) => type.code),
    );
    const ratePlan = wordIn(
      sentence,
      context.ratePlans.map((plan) => plan.code),
    );
    const [from, to] = dates;
    if (!roomType || amount === null || !from) return null;
    return {
      tool: "set_price",
      input: {
        roomType,
        ratePlan: ratePlan ?? undefined,
        from,
        to: to ?? from,
        amountCents: amount,
      },
    };
  }
  if (!code) return null;
  if (/\b(cancela|anula)/i.test(sentence)) {
    return { tool: "cancel_reservation", input: { reservation: code } };
  }
  const room = sentence.match(/\b(?:habitaci[oó]n|hab\.?|la|en)\s+(\d{2,4})\b/i)?.[1];
  if (room && !dates.length) {
    return { tool: "assign_room", input: { reservation: code, room } };
  }
  if (dates.length) {
    const [first, second] = dates;
    if (/\bsalida\b/i.test(sentence) && !second) {
      return { tool: "move_reservation", input: { reservation: code, checkOut: first } };
    }
    return {
      tool: "move_reservation",
      input: { reservation: code, checkIn: first, checkOut: second },
    };
  }
  return null;
};

/** Sinónimos de cada campo en los Excel de otros programas. */

const DRAFTS = {
  es: {
    welcome: (f: DraftFacts) => ({
      subject: `Bienvenida a ${f.hotelName}`,
      body: `Hola, ${f.guestName}:\n\nGracias por elegir ${f.hotelName}. Te esperamos el ${f.checkIn} para ${f.nights} ${f.nights === 1 ? "noche" : "noches"} en ${f.roomTypeName} (reserva ${f.code}).\n\nEstamos en ${f.hotelAddress}. Si necesitas algo antes de llegar, responde a este mensaje.\n\nUn saludo,\n${f.hotelName}`,
    }),
    pre_arrival: (f: DraftFacts) => ({
      subject: `Tu llegada a ${f.hotelName}`,
      body: `Hola, ${f.guestName}:\n\nYa queda poco: te esperamos el ${f.checkIn}. La habitación está lista a partir de las 15:00 y puedes dejar las maletas antes si llegas pronto.\n\n¿Nos dices a qué hora calculas llegar?\n\nUn saludo,\n${f.hotelName}`,
    }),
    thanks: (f: DraftFacts) => ({
      subject: `Gracias por alojarte en ${f.hotelName}`,
      body: `Hola, ${f.guestName}:\n\nGracias por pasar estos días con nosotros. Esperamos verte pronto de nuevo.\n\nSi tienes un momento, nos ayuda mucho que cuentes tu experiencia.\n\nUn saludo,\n${f.hotelName}`,
    }),
  },
  en: {
    welcome: (f: DraftFacts) => ({
      subject: `Welcome to ${f.hotelName}`,
      body: `Hello ${f.guestName},\n\nThank you for choosing ${f.hotelName}. We look forward to welcoming you on ${f.checkIn} for ${f.nights} ${f.nights === 1 ? "night" : "nights"} in ${f.roomTypeName} (booking ${f.code}).\n\nWe are at ${f.hotelAddress}. If you need anything before you arrive, just reply to this message.\n\nKind regards,\n${f.hotelName}`,
    }),
    pre_arrival: (f: DraftFacts) => ({
      subject: `Your arrival at ${f.hotelName}`,
      body: `Hello ${f.guestName},\n\nNot long now: we expect you on ${f.checkIn}. Your room is ready from 3 pm and you can leave your luggage earlier if you arrive sooner.\n\nCould you let us know your estimated arrival time?\n\nKind regards,\n${f.hotelName}`,
    }),
    thanks: (f: DraftFacts) => ({
      subject: `Thank you for staying at ${f.hotelName}`,
      body: `Hello ${f.guestName},\n\nThank you for spending these days with us. We hope to see you again soon.\n\nIf you have a moment, sharing your experience helps us a lot.\n\nKind regards,\n${f.hotelName}`,
    }),
  },
} as const;

/** Respuestas de chat con plantillas sobre las cifras del hotel. */
const answer = (text: string, facts: HotelFacts) => {
  const asks = (pattern: RegExp) => pattern.test(text);
  if (asks(/ocupaci|ocupad|llen|libres?\b|disponib/i)) {
    const share = facts.roomsTotal
      ? Math.round((facts.occupiedTonight / facts.roomsTotal) * 100)
      : 0;
    return `Esta noche tienes ${facts.occupiedTonight} de ${facts.roomsTotal} habitaciones ocupadas (${share} %), así que quedan ${facts.roomsTotal - facts.occupiedTonight} libres.`;
  }
  if (asks(/llega|entra|check.?in/i)) {
    return facts.arrivalsToday
      ? `Hoy llegan ${facts.arrivalsToday} ${facts.arrivalsToday === 1 ? "reserva" : "reservas"}. Las tienes en Llegadas.`
      : "Hoy no llega nadie.";
  }
  if (asks(/sal(e|en|ida)|se van|check.?out/i)) {
    return facts.departuresToday
      ? `Hoy salen ${facts.departuresToday} ${facts.departuresToday === 1 ? "reserva" : "reservas"}.`
      : "Hoy no sale nadie.";
  }
  if (asks(/sin habitaci|asign/i)) {
    return facts.unassignedSoon
      ? `En los próximos 7 días hay ${facts.unassignedSoon} reservas sin habitación. En Planning tienes una propuesta para asignarlas todas; o dime «pon la R-0012 en la 104».`
      : "Todas las reservas de los próximos 7 días tienen habitación.";
  }
  if (asks(/^(hola|buenas|buenos)/i)) {
    return "¡Hola! Pregúntame por la ocupación, las llegadas o las salidas de hoy, o pídeme un cambio y te lo propongo.";
  }
  return "Aún no sé responder a eso. Puedo contarte la ocupación de esta noche, las llegadas y salidas de hoy o las reservas sin habitación, y proponerte cambios como «pon la R-0387 en la 105».";
};

export class SimulatedAiClient implements AiClient {
  /** Con `failure`, simula un proveedor que falla con ese error. */
  constructor(private readonly failure?: string) {}

  private check() {
    if (this.failure) throw new Error(this.failure);
  }

  private async propose({ text, context }: { text: string; context: AiContext }) {
    this.check();
    const sentences = text
      .split(
        /\s*(?:;|\n|\.\s|\s+y\s+(?=(?:asigna|pon|mete|mueve|cambia|pasa|cancela|anula|sube|baja)))\s*/i,
      )
      .filter(Boolean);
    const calls = sentences
      .map((sentence) => understand(sentence, context) ?? understandOperation(sentence))
      .filter((call) => call !== null);
    return {
      reply: calls.length
        ? calls.length === 1
          ? "Te propongo este cambio. Revísalo y confírmalo."
          : `Te propongo ${calls.length} cambios. Revísalos y confírmalos.`
        : "No lo he entendido. Prueba con «pon la R-0387 en la 105», «cancela la R-0412» o «la DBS a 120 € del 24 al 26 de diciembre».",
      calls,
    };
  }

  async chat({ text, context }: { text: string; context: AiContext & { facts: HotelFacts } }) {
    const proposal = await this.propose({ text, context });
    if (proposal.calls.length) return proposal;
    return { reply: answer(text, context.facts), calls: [] };
  }

  /**
   * La revisión, sin modelo: comprueba que ve el estado del hotel y propone siempre lo mismo,
   * una mejora que se puede aplicar (un precio) y otra imposible (una reserva que no existe),
   * que hostar.ia debe descartar. Lo ya descartado por el hotel no lo repite.
   */
  async review(input: {
    context: AiContext & { facts: HotelFacts };
    snapshot: string;
    declined: string[];
  }) {
    this.check();
    if (!input.snapshot.includes("Ocupación de las próximas 14 noches")) {
      throw new Error("La revisión no ha recibido el estado del hotel");
    }
    const type = input.context.roomTypes[0]?.code ?? "DBL";
    const tomorrow = addDays(input.context.today, 1);
    const suggestions = [
      {
        title: `Subir ${type} mañana`,
        why: "Mucha demanda para mañana y el precio está por debajo de la semana pasada.",
        calls: [
          {
            tool: "set_price",
            input: { roomType: type, from: tomorrow, to: tomorrow, amountCents: 15_000 },
          },
        ],
      },
      {
        title: "Cancelar una reserva que no existe",
        why: "Esta no se puede aplicar: hostar.ia no la enseña.",
        calls: [{ tool: "cancel_reservation", input: { reservation: "R-9999" } }],
      },
    ].filter((suggestion) => !input.declined.includes(suggestion.title));
    return { summary: "El hotel va bien; hay margen en el precio de mañana.", suggestions };
  }

  async draftMessage(input: { purpose: DraftPurpose; language: "es" | "en"; facts: DraftFacts }) {
    this.check();
    return DRAFTS[input.language][input.purpose](input.facts);
  }

  /**
   * Reservas: la pestaña donde más campos imprescindibles encajan por nombre. Huéspedes: otra
   * con documento o nacionalidad. Habitaciones: otra con número y tipo, sin fechas.
   */
  async mapColumns(input: { sheets: SheetSummary[] }): Promise<ColumnsAnswer> {
    this.check();
    const scored = input.sheets.map((sheet) => {
      const mapping = mapByTemplate(sheet.headers, IMPORT_FIELDS);
      const score = REQUIRED_IMPORT_FIELDS.filter((field) => mapping[field]).length;
      return { sheet: sheet.name, mapping, score };
    });
    const best = [...scored].sort((a, b) => b.score - a.score)[0];
    const reservations = best?.sheet ?? null;
    const others = input.sheets.filter((sheet) => sheet.name !== reservations);
    const guestSheet = others.find((sheet) => {
      const mapping = mapByTemplate(sheet.headers, GUEST_IMPORT_FIELDS, GUEST_SYNONYMS);
      return Boolean(mapping.documentNumber || mapping.nationality || mapping.birthDate);
    });
    const roomSheet = others.find((sheet) => {
      if (sheet === guestSheet) return false;
      const mapping = mapByTemplate(sheet.headers, ROOM_IMPORT_FIELDS, ROOM_SYNONYMS);
      const dated = sheet.headers.some((header) => /llegada|arrival|entrada/.test(fold(header)));
      return Boolean(mapping.number && mapping.roomType && !dated);
    });
    return {
      sheet: reservations,
      mapping: best?.mapping ?? {},
      guests: guestSheet
        ? {
            sheet: guestSheet.name,
            mapping: mapByTemplate(guestSheet.headers, GUEST_IMPORT_FIELDS, GUEST_SYNONYMS),
          }
        : null,
      rooms: roomSheet
        ? {
            sheet: roomSheet.name,
            mapping: mapByTemplate(roomSheet.headers, ROOM_IMPORT_FIELDS, ROOM_SYNONYMS),
          }
        : null,
    };
  }
}
