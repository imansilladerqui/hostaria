import type { ImportGuest } from "@hostaria/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Transaction } from "../db/hotelScope.js";
import { guests, reservationGuests } from "../db/schema.js";

/**
 * El titular tal como viene en la exportación del programa anterior: nombre y contacto de la
 * pestaña de reservas y, si había otro archivo de huéspedes, sus datos del parte.
 */
export type ImportedHolder = {
  name: string;
  email: string | null;
  phone: string | null;
  details?: ImportGuest | null;
};

/**
 * «García López, Ana» → Ana / García / López; «Ana García López» → igual. El primer apellido
 * y el segundo, como los pide el parte de viajeros; si solo hay un nombre, sin apellidos.
 */
export const splitName = (name: string) => {
  const clean = name.replace(/\s+/g, " ").trim();
  const comma = clean.indexOf(",");
  const first = comma >= 0 ? clean.slice(comma + 1).trim() : (clean.split(" ")[0] ?? "");
  const surnames = (comma >= 0 ? clean.slice(0, comma) : clean.split(" ").slice(1).join(" "))
    .trim()
    .split(" ")
    .filter(Boolean);
  return {
    firstName: (first || clean).slice(0, 60),
    lastName1: (surnames[0] ?? "").slice(0, 60),
    lastName2: surnames.slice(1).join(" ").slice(0, 60) || null,
  };
};

/**
 * Da al titular de una reserva importada su ficha de huésped. La busca por documento y, si
 * no, por email: quien repite no se duplica, y a su ficha se le completa lo que le faltaba
 * (sin pisar lo que ya tenía). Si no está, se crea con lo que haya. Lo que falte del parte
 * llega en el check-in, que completa esta misma ficha.
 */
export const linkImportedHolder = async (
  tx: Transaction,
  hotelId: string,
  reservationId: string,
  holder: ImportedHolder,
) => {
  const [linked] = await tx
    .select({ id: reservationGuests.guestId })
    .from(reservationGuests)
    .where(eq(reservationGuests.reservationId, reservationId))
    .limit(1);
  if (linked) return;
  const details = holder.details ?? null;
  const email = (holder.email ?? details?.email)?.trim().toLowerCase() || null;
  const phone = holder.phone ?? details?.phone ?? null;
  const document =
    details?.documentType && details.documentNumber
      ? { documentType: details.documentType, documentNumber: details.documentNumber }
      : null;
  const [byDocument] = document
    ? await tx
        .select({ id: guests.id })
        .from(guests)
        .where(
          and(
            eq(guests.hotelId, hotelId),
            eq(guests.documentType, document.documentType),
            eq(guests.documentNumber, document.documentNumber),
          ),
        )
        .limit(1)
    : [];
  const [byEmail] =
    !byDocument && email
      ? await tx
          .select({ id: guests.id })
          .from(guests)
          .where(and(eq(guests.hotelId, hotelId), sql`lower(${guests.email}) = ${email}`))
          .limit(1)
      : [];
  const known = byDocument ?? byEmail;
  const fields = {
    birthDate: details?.birthDate ?? null,
    sex: details?.sex ?? null,
    nationality: details?.nationality ?? null,
    address: details?.address ?? null,
    city: details?.city ?? null,
    postalCode: details?.postalCode ?? null,
    country: details?.country ?? null,
  };
  let guestId = known?.id;
  if (known) {
    // Solo lo que estaba en blanco; el documento, si no lo tenía y nadie más lo usa.
    await tx
      .update(guests)
      .set({
        email: sql`coalesce(${guests.email}, ${email})`,
        phone: sql`coalesce(${guests.phone}, ${phone})`,
        birthDate: sql`coalesce(${guests.birthDate}, ${fields.birthDate}::date)`,
        sex: sql`coalesce(${guests.sex}, ${fields.sex}::sex)`,
        nationality: sql`coalesce(${guests.nationality}, ${fields.nationality})`,
        address: sql`coalesce(${guests.address}, ${fields.address})`,
        city: sql`coalesce(${guests.city}, ${fields.city})`,
        postalCode: sql`coalesce(${guests.postalCode}, ${fields.postalCode})`,
        country: sql`coalesce(${guests.country}, ${fields.country})`,
        updatedAt: new Date(),
      })
      .where(eq(guests.id, known.id));
    if (document && !byDocument) {
      await tx
        .update(guests)
        .set(document)
        .where(and(eq(guests.id, known.id), sql`${guests.documentType} is null`));
    }
  } else {
    const [created] = await tx
      .insert(guests)
      .values({ hotelId, ...splitName(holder.name), email, phone, ...fields, ...document })
      .returning({ id: guests.id });
    guestId = created?.id;
  }
  if (!guestId) throw new Error("INSERT sin fila devuelta");
  await tx
    .insert(reservationGuests)
    .values({ hotelId, reservationId, guestId, position: 0 })
    .onConflictDoNothing();
};
