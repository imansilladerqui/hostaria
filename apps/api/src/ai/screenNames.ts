import { eq } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { cancellationPolicies, ratePlans, reservations, rooms, roomTypes } from "../db/schema.js";

/**
 * La IA habla como recepción: escribe lo que ve en pantalla («R-1», «STD», «Doble superior»,
 * «la 112») donde la API pide un id. Aquí se traduce, con los datos del hotel (la RLS ya
 * limita las filas a este hotel), para cualquier operación. Lo que no existe se explica y no se
 * propone nada; lo que ya es un id pasa tal cual.
 */

export class UnknownName extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sin tildes, sin mayúsculas, sin espacios de más: «Doble Superior » = «doble superior». */
export const folded = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** «R-0412», «r-412», «R 412», «reserva 412» → 412. Otra cosa, null. */
export const reservationNumber = (value: string) => {
  const match = folded(value).match(/^(?:r|reserva)[\s.-]*0*(\d{1,9})$/);
  return match ? Number(match[1]) : null;
};

/** «la 112», «hab. 112», «habitación 112», «room 112» → «112». */
export const roomNumber = (value: string) =>
  value
    .trim()
    .replace(/^(?:la|el)\s+/i, "")
    .replace(/^(?:habitaci[oó]n|hab\.?|room|nº|n\.?º?)\s*/i, "")
    .trim();

type Entity = "ratePlan" | "roomType" | "room" | "reservation" | "cancellationPolicy";

const NAMES: Record<Entity, string> = {
  ratePlan: "ningún plan de tarifa",
  roomType: "ningún tipo de habitación",
  room: "ninguna habitación",
  reservation: "ninguna reserva",
  cancellationPolicy: "ninguna política de cancelación",
};

/** Los campos del cuerpo o la consulta que piden un id, y de qué. */
const FIELDS: Record<string, Entity> = {
  ratePlanId: "ratePlan",
  ratePlanIds: "ratePlan",
  roomTypeId: "roomType",
  roomTypeIds: "roomType",
  roomId: "room",
  roomIds: "room",
  reservationId: "reservation",
  cancellationPolicyId: "cancellationPolicy",
};

/** El tramo de la ruta antes de «{id}» dice de qué es ese id. */
const PATHS: Record<string, Entity> = {
  "rate-plans": "ratePlan",
  "room-types": "roomType",
  rooms: "room",
  reservations: "reservation",
  "cancellation-policies": "cancellationPolicy",
};

/** Busca una fila por lo que se ve de ella. Una sola consulta por tipo y llamada. */
const finder = (db: Database) => {
  const cache = new Map<Entity, Promise<{ id: string; keys: string[] }[]>>();
  const load = (entity: Entity) => {
    const cached = cache.get(entity);
    if (cached) return cached;
    const loaded = (async () => {
      switch (entity) {
        case "ratePlan":
          return (
            await db
              .select({ id: ratePlans.id, a: ratePlans.code, b: ratePlans.name })
              .from(ratePlans)
          ).map((row) => ({ id: row.id, keys: [row.a, row.b] }));
        case "roomType":
          return (
            await db
              .select({ id: roomTypes.id, a: roomTypes.code, b: roomTypes.name })
              .from(roomTypes)
          ).map((row) => ({ id: row.id, keys: [row.a, row.b] }));
        case "room":
          return (await db.select({ id: rooms.id, a: rooms.number }).from(rooms)).map((row) => ({
            id: row.id,
            keys: [row.a],
          }));
        case "cancellationPolicy":
          return (
            await db
              .select({ id: cancellationPolicies.id, a: cancellationPolicies.name })
              .from(cancellationPolicies)
          ).map((row) => ({ id: row.id, keys: [row.a] }));
        case "reservation":
          return [];
      }
    })();
    cache.set(entity, loaded);
    return loaded;
  };

  return async (entity: Entity, value: string): Promise<string> => {
    const clean = value.trim();
    if (UUID.test(clean)) return clean;
    if (entity === "reservation") {
      const number = reservationNumber(clean);
      const [row] =
        number === null
          ? []
          : await db
              .select({ id: reservations.id })
              .from(reservations)
              .where(eq(reservations.code, number));
      if (!row) throw new UnknownName(`No hay ${NAMES[entity]} «${value}».`);
      return row.id;
    }
    const wanted = folded(entity === "room" ? roomNumber(clean) : clean);
    const rows = await load(entity);
    const match = rows.filter((row) => row.keys.some((key) => folded(key) === wanted));
    if (match.length !== 1 || !match[0]) {
      throw new UnknownName(
        match.length
          ? `«${value}» puede ser más de una cosa: concreta.`
          : `No hay ${NAMES[entity]} «${value}».`,
      );
    }
    return match[0].id;
  };
};

/** Traduce los campos de id de un cuerpo o una consulta (también listas de ids). */
export const resolveNames = async (db: Database, fields: Record<string, unknown>) => {
  const find = finder(db);
  const out: Record<string, unknown> = { ...fields };
  for (const [key, value] of Object.entries(fields)) {
    const entity = FIELDS[key];
    if (!entity) continue;
    if (typeof value === "string" && value.trim()) out[key] = await find(entity, value);
    else if (Array.isArray(value))
      out[key] = await Promise.all(
        value.map((item) => (typeof item === "string" ? find(entity, item) : item)),
      );
  }
  return out;
};

/** Traduce un parámetro de la ruta, por el tramo que tiene delante: /api/rooms/{id} → habitación. */
export const resolvePathParam = (db: Database, path: string, name: string, value: string) => {
  const segments = path.split("/");
  const at = segments.indexOf(`{${name}}`);
  const entity = PATHS[segments[at - 1] ?? ""] ?? FIELDS[name];
  return entity ? finder(db)(entity, value) : Promise.resolve(value);
};
