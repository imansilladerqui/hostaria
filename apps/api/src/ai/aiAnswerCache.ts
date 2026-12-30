import { createHash } from "node:crypto";
import { AI_MODEL, type IsoDate, type Role } from "@hostaria/shared";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { aiAnswers } from "../db/schema.js";
import { plain } from "./aiOwnAnswers.js";
import { hotelFingerprint } from "./hotelSnapshot.js";

/** Lo que vale una respuesta guardada, si en el hotel no cambia nada. */
const TTL_MINUTES = 60;
/** Pasado este rato sin hablar, una pregunta completa empieza conversación nueva. */
const PAUSE_MINUTES = 30;

/**
 * Los grupos de datos cuya huella se vigila. Una respuesta que leyó otra cosa (facturas, equipo)
 * no se guarda: no sabríamos cuándo deja de ser cierta.
 */
const WATCHED_AREAS = new Set(["Reservas", "Tarifas", "Huéspedes", "Inventario"]);
export const isWatched = (area: string) => WATCHED_AREAS.has(area);

/** «¿Y mañana?», «cámbiala», «esa reserva»: solo se entiende con lo de antes. */
const REFERS_BACK =
  /^(?:y|e|o|pero|entonces|and|but|so|then|si|no|vale|ok|yes)\b|\b(?:es[eoa]s?|est[eoa]s|aquel(?:la|los|las)?|ell[oa]s?|el mismo|la misma|lo mismo|anterior(?:es)?|tambien|otr[oa]s?|primer[oa]|segund[oa]|ultim[oa]|that|those|these|it|them|him|her|same|previous|also|another|first|last)\b|\w+(?:ar|er|ir|a|e|as|es)(?:lo|la|los|las|le|les|selo|sela)\b/;

/** ¿La pregunta se entiende sola? Corta o con referencias, no: necesita la conversación. */
export const standsAlone = (text: string) => {
  const words = plain(text);
  return words.split(" ").length >= 4 && !REFERS_BACK.test(words);
};

export const isFreshStart = (lastMessageAt: Date | undefined) =>
  !lastMessageAt || Date.now() - lastMessageAt.getTime() > PAUSE_MINUTES * 60_000;

/**
 * La clave de una respuesta: la pregunta, el rol (cada uno ve lo suyo) y los datos del hotel. Si
 * cambia una reserva, un precio, un huésped o una habitación, la clave es otra y se vuelve a
 * preguntar.
 */
export const answerKey = async (db: Database, role: Role, today: IsoDate, text: string) => {
  const setup = await db.execute<{ print: string }>(sql`select md5(concat_ws('|',
    (select string_agg(t::text, ',' order by t.id) from room_types t),
    (select string_agg(r::text, ',' order by r.id) from rooms r),
    (select string_agg(p::text, ',' order by p.id) from rate_plans p),
    (select string_agg(c::text, ',' order by c.id) from cancellation_policies c),
    (select count(*) from reservation_guests)
  )) as print`);
  return createHash("sha256")
    .update(
      [AI_MODEL, role, plain(text), await hotelFingerprint(db, today), setup.rows[0]?.print].join(
        "\n",
      ),
    )
    .digest("hex");
};

export const savedAnswer = async (db: Database, hotelId: string, key: string) => {
  const [row] = await db
    .select({ reply: aiAnswers.reply })
    .from(aiAnswers)
    .where(
      and(
        eq(aiAnswers.hotelId, hotelId),
        eq(aiAnswers.key, key),
        gt(aiAnswers.createdAt, sql`now() - make_interval(mins => ${TTL_MINUTES})`),
      ),
    );
  return row?.reply ?? null;
};

/** Guarda la respuesta y tira las caducadas del hotel: llevan nombres y ya no sirven. */
export const saveAnswer = async (db: Database, hotelId: string, key: string, reply: string) => {
  await db
    .delete(aiAnswers)
    .where(
      and(
        eq(aiAnswers.hotelId, hotelId),
        lt(aiAnswers.createdAt, sql`now() - make_interval(mins => ${TTL_MINUTES})`),
      ),
    );
  await db
    .insert(aiAnswers)
    .values({ hotelId, key, reply })
    .onConflictDoUpdate({
      target: [aiAnswers.hotelId, aiAnswers.key],
      set: { reply, createdAt: sql`now()` },
    });
};
