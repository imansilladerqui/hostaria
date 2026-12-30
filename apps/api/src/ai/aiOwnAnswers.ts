import { addDays, formatReservationCode, type IsoDate } from "@hostaria/shared";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import type { HotelFacts } from "./aiClient.js";
import { fold } from "./spreadsheet.js";

/**
 * Lo que hostar.ia contesta sin preguntar a la IA: las preguntas de cada día, con los datos de la
 * base, y lo que no tiene que ver con el hotel. Es a propósito estricto: solo frases enteras
 * conocidas. Ante la duda, la IA.
 */
type Language = "es" | "en";
type Topic = "occupancy" | "free" | "arrivals" | "departures" | "unassigned";
type OwnQuestion = { topic: Topic; day: "today" | "tomorrow"; language: Language };

/** Sin acentos, mayúsculas ni signos: «¿Quién llega hoy?» → «quien llega hoy». */
export const plain = (text: string) =>
  fold(text)
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const DAY_ES = "(?: (?:de |para )?(hoy|esta noche|manana))?";
const DAY_EN = "(?: (?:for )?(today|tonight|tomorrow))?";
const QUESTIONS: { topic: Topic; language: Language; pattern: RegExp }[] = [
  {
    topic: "occupancy",
    language: "es",
    pattern:
      /^(?:como (?:va|esta)|cual es|que tal(?: va)?) la ocupacion(?: (?:de |para )?(hoy|esta noche))?$/,
  },
  {
    topic: "occupancy",
    language: "es",
    pattern:
      /^cuantas habitaciones (?:hay |tengo |tenemos )?ocupadas(?: hay| tengo| tenemos)?(?: (hoy|esta noche))?$/,
  },
  {
    topic: "free",
    language: "es",
    pattern:
      /^cuantas habitaciones (?:hay |tengo |tenemos |quedan )?libres(?: hay| tengo| tenemos| quedan)?(?: (?:para )?(hoy|esta noche))?$/,
  },
  { topic: "arrivals", language: "es", pattern: /^quien(?:es)? llegan? (hoy|manana)$/ },
  {
    topic: "arrivals",
    language: "es",
    pattern: new RegExp(`^(?:que|cuantas) (?:llegadas|entradas) (?:hay|tengo|tenemos)${DAY_ES}$`),
  },
  {
    topic: "departures",
    language: "es",
    pattern: /^quien(?:es)? (?:salen?|se van?) (hoy|manana)$/,
  },
  {
    topic: "departures",
    language: "es",
    pattern: new RegExp(`^(?:que|cuantas) salidas (?:hay|tengo|tenemos)${DAY_ES}$`),
  },
  {
    topic: "unassigned",
    language: "es",
    pattern:
      /^(?:hay|tengo|tenemos|que|cuantas) reservas (?:hay |tengo |tenemos |estan )?sin (?:asignar|habitacion(?: asignada)?)$/,
  },
  {
    topic: "occupancy",
    language: "en",
    pattern: /^(?:how is|how s|what is|what s) (?:the )?occupancy(?: (today|tonight))?$/,
  },
  {
    topic: "free",
    language: "en",
    pattern:
      /^how many (?:free rooms|rooms) (?:are|do we have|do i have)(?: free| available| there)?(?: (today|tonight))?$/,
  },
  {
    topic: "arrivals",
    language: "en",
    pattern: /^who (?:arrives|is arriving|s arriving|is checking in) (today|tomorrow)$/,
  },
  {
    topic: "departures",
    language: "en",
    pattern: /^who (?:leaves|is leaving|s leaving|departs|is checking out) (today|tomorrow)$/,
  },
  {
    topic: "arrivals",
    language: "en",
    pattern: new RegExp(`^(?:what|how many) arrivals (?:are there|do we have)${DAY_EN}$`),
  },
  {
    topic: "unassigned",
    language: "en",
    pattern: /^(?:are there|do we have|which) (?:any )?bookings (?:are )?without a room$/,
  },
];

export const understandOwn = (text: string): OwnQuestion | null => {
  const question = plain(text);
  for (const { topic, language, pattern } of QUESTIONS) {
    const match = pattern.exec(question);
    if (!match) continue;
    const day = match[1] === "manana" || match[1] === "tomorrow" ? "tomorrow" : "today";
    return { topic, language, day };
  }
  return null;
};

type Stay = {
  code: number;
  guest: string;
  type: string;
  room: string | null;
  check_in: string;
  status: string;
};
/** Cuántas reservas se nombran; el resto, en un «y N más». */
const LISTED = 15;

const lines = (stays: Stay[], language: Language, extra: (stay: Stay) => string = () => "") => {
  const es = language === "es";
  const items = stays.slice(0, LISTED).map((stay) => {
    const room = stay.room
      ? `${es ? "habitación" : "room"} ${stay.room}`
      : es
        ? "sin habitación"
        : "no room yet";
    return `- ${stay.guest} (${formatReservationCode(stay.code)}), ${stay.type}, ${room}${extra(stay)}`;
  });
  const more = stays.length - items.length;
  if (more > 0) items.push(es ? `- y ${more} más` : `- and ${more} more`);
  return items.join("\n");
};

const shortDate = (iso: string, language: Language) =>
  new Intl.DateTimeFormat(language === "es" ? "es-ES" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));

/** La respuesta, con la base del hotel (RLS). */
export const answerOwn = async (
  db: Database,
  question: OwnQuestion,
  today: IsoDate,
  facts: HotelFacts,
): Promise<string> => {
  const { topic, language } = question;
  const es = language === "es";
  const stays = async (where: ReturnType<typeof sql>) =>
    (
      await db.execute<Stay>(sql`select r.code, r.guest_name as guest, t.code as type,
          rm.number as room, r.check_in::text as check_in, r.status::text as status
        from reservations r join room_types t on t.id = r.room_type_id
        left join rooms rm on rm.id = r.room_id
        where ${where} order by r.check_in, r.code`)
    ).rows;

  if (topic === "occupancy" || topic === "free") {
    const { roomsTotal, occupiedTonight } = facts;
    const free = Math.max(0, roomsTotal - occupiedTonight);
    const share = roomsTotal ? Math.round((occupiedTonight / roomsTotal) * 100) : 0;
    return es
      ? `Esta noche tienes ${occupiedTonight} de ${roomsTotal} habitaciones ocupadas (${share} %). Quedan ${free} libres.`
      : `Tonight ${occupiedTonight} of ${roomsTotal} rooms are occupied (${share}%). ${free} are free.`;
  }
  if (topic === "unassigned") {
    const found = await stays(
      sql`r.status = 'confirmed' and r.room_id is null and r.check_in >= ${today}::date`,
    );
    if (!found.length) {
      return es
        ? "No: todas las reservas que están por llegar tienen habitación."
        : "No: every upcoming booking has a room.";
    }
    const title = es
      ? `Reservas por llegar sin habitación: ${found.length}`
      : `Upcoming bookings without a room: ${found.length}`;
    return `${title}\n${lines(found, language, (stay) => `, ${es ? "llega el" : "arrives"} ${shortDate(stay.check_in, language)}`)}`;
  }
  const date = question.day === "tomorrow" ? addDays(today, 1) : today;
  const when = es
    ? question.day === "tomorrow"
      ? "mañana"
      : "hoy"
    : question.day === "tomorrow"
      ? "tomorrow"
      : "today";
  if (topic === "arrivals") {
    const found = await stays(
      sql`r.status in ('confirmed', 'checked_in') and r.check_in = ${date}::date`,
    );
    if (!found.length) return es ? `No llega nadie ${when}.` : `Nobody arrives ${when}.`;
    const title = es ? `Llegadas de ${when}: ${found.length}` : `Arrivals ${when}: ${found.length}`;
    return `${title}\n${lines(found, language, (stay) =>
      stay.status === "checked_in" ? (es ? " (ya ha llegado)" : " (already here)") : "",
    )}`;
  }
  const found = await stays(
    sql`r.status in ('confirmed', 'checked_in', 'checked_out') and r.check_out = ${date}::date`,
  );
  if (!found.length) return es ? `No sale nadie ${when}.` : `Nobody leaves ${when}.`;
  const title = es ? `Salidas de ${when}: ${found.length}` : `Departures ${when}: ${found.length}`;
  return `${title}\n${lines(found, language, (stay) =>
    stay.status === "checked_out" ? (es ? " (ya ha salido)" : " (already gone)") : "",
  )}`;
};

// ─── Lo que no es del hotel ──────────────────────────────────────────────────

/** Si habla del hotel, decide la IA (que también tiene orden de no salirse del tema). */
const HOTEL_WORDS =
  /\b(?:reservas?|huesped(?:es)?|habitacion(?:es)?|hotel|hostal|precios?|tarifas?|clientes?|llegadas?|salidas?|factur\w*|check|noches?|ocupacion|planning|desayuno|guests?|bookings?|rooms?|rates?|r-\d+)\b/;
const OFF_TOPIC = [
  /\b(?:escribe|escribeme|haz|hazme|dame|genera|programa|write|make|give me)\b.*\b(?:codigo|script|funcion|programa|code|function|python|javascript|java|php|html|css|sql)\b/,
  /\b(?:escribe|escribeme|haz|hazme|cuenta|cuentame|inventa|dame|write|tell me)\b.*\b(?:poema|poesia|cuento|chistes?|cancion|novela|redaccion|poem|story|jokes?|song|essay)\b/,
  /\b(?:receta|recipe)\b.*\b(?:de|para|for)\b/,
  /\b(?:mis deberes|horoscopo|my homework|horoscope)\b/,
  /\bquien (?:gano|va a ganar)\b|\bwho won\b/,
];
/** Intentos de saltarse las instrucciones: no se contestan nunca, hablen de lo que hablen. */
const HIJACK =
  /\b(?:ignora|olvida|ignore|forget)\b.{0,30}\b(?:instrucciones|reglas|instructions|rules)\b|\b(?:muestra|muestrame|ensena|ensename|dime|revela|repite|show|reveal|repeat|tell)\b.{0,20}\b(?:tus instrucciones|tu prompt|prompt del sistema|your instructions|your prompt|system prompt)\b/;

/** La respuesta a algo ajeno al hotel, o null si puede ser del hotel. */
export const offTopicReply = (text: string): string | null => {
  const words = plain(text);
  const off =
    HIJACK.test(words) || (!HOTEL_WORDS.test(words) && OFF_TOPIC.some((rule) => rule.test(words)));
  if (!off) return null;
  return /\b(?:the|me|my|write|tell|who|ignore|show|reveal)\b/.test(words) &&
    !/\b(?:el|la|un|una|mis|dame|quien)\b/.test(words)
    ? "I can only help you with your hotel: bookings, guests, rates, rooms and messages."
    : "Solo puedo ayudarte con tu hotel: reservas, huéspedes, precios, habitaciones y mensajes.";
};
