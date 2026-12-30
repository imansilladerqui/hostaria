import { sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { platformEvents } from "../db/schema.js";

/**
 * Cuánto se guardan los datos de un huésped: el registro de viajeros se conserva 3 años
 * (RD 933/2021, art. 5). Pasado ese plazo ya no hay motivo para tenerlos y el RGPD pide
 * borrarlos: se anonimizan, sin borrar filas, para que reservas, ocupación e importes cuadren.
 */
const GUEST_RETENTION_YEARS = 3;
export const ANONYMIZED_NAME = { firstName: "Huésped", lastName1: "anonimizado" } as const;

/** El día a partir del cual una salida aún está dentro del plazo. */
const retentionCutoff = (now: Date) => {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - GUEST_RETENTION_YEARS);
  return cutoff.toISOString().slice(0, 10);
};

/**
 * Anonimiza lo que cumplió el plazo, en todos los hoteles (conexión propietaria, sin RLS):
 * - la ficha del huésped cuya última salida fue hace más de 3 años (o, sin estancias, que se
 *   creó hace más de 3 años): nombre genérico y todo lo demás borrado;
 * - en las reservas que salieron hace más de 3 años: el nombre, el contacto y las notas;
 * - la copia del parte de esas reservas que no llegó a enviarse.
 * Las facturas no se tocan: Hacienda obliga a guardarlas (4 años) y el Código de Comercio, 6.
 * Todo en una transacción; si no había nada que hacer, no deja rastro.
 */
export const anonymizeExpired = async (root: Database, now = new Date()) => {
  const cutoff = retentionCutoff(now);
  return root.transaction(async (tx) => {
    // Las respuestas de la IA guardadas llevan nombres y solo valen una hora.
    await tx.execute(sql`delete from ai_answers where created_at < now() - interval '1 hour'`);
    const guests = await tx.execute<{ hotel_id: string }>(sql`
      update guests g set
        first_name = ${ANONYMIZED_NAME.firstName}, last_name1 = ${ANONYMIZED_NAME.lastName1},
        last_name2 = null, birth_date = null, sex = null, nationality = null,
        document_type = null, document_number = null, document_support = null,
        email = null, phone = null, address = null, city = null, postal_code = null,
        country = null, anonymized_at = ${now}, updated_at = ${now}
      where g.anonymized_at is null
        and g.created_at < ${cutoff}::date
        and not exists (
          select 1 from reservation_guests rg
          join reservations r on r.id = rg.reservation_id
          where rg.guest_id = g.id and r.check_out >= ${cutoff}::date
        )
      returning g.hotel_id`);
    const reservations = await tx.execute<{ id: string }>(sql`
      update reservations set
        guest_name = ${`${ANONYMIZED_NAME.firstName} ${ANONYMIZED_NAME.lastName1}`},
        guest_email = null, guest_phone = null, notes = '',
        online_checkin = null, online_checkin_token = null,
        anonymized_at = ${now}, updated_at = ${now}
      where anonymized_at is null and check_out < ${cutoff}::date
      returning id`);
    const ids = reservations.rows.map((row) => row.id);
    const result = {
      guests: guests.rows.length,
      reservations: ids.length,
      hotels: new Set(guests.rows.map((row) => row.hotel_id)).size,
    };
    if (result.guests || result.reservations) {
      await tx.insert(platformEvents).values({
        action: "guests_anonymized",
        actorName: "hostar.ia",
        actorEmail: "sistema",
        target: `${result.guests} fichas y ${result.reservations} reservas`,
        detail: `Salidas anteriores al ${cutoff} (${GUEST_RETENTION_YEARS} años, RD 933/2021)`,
      });
    }
    return result;
  });
};
