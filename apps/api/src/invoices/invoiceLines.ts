import { ACCOMMODATION_VAT_BP, type InvoiceLine, splitVat } from "@hostaria/shared";

type Night = { date: string; amountCents: number };
type Stay = { typeCode: string; typeName: string; roomNumber: string | null };

/** «21/12/2026»: así se lee una fecha en una factura española. */
export const spanishDate = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};

/**
 * Las líneas de alojamiento: una por tramo de noches seguidas al mismo precio. Una estancia de
 * 30 noches a precio fijo es una línea, no 30; si el precio cambia (fin de semana), otra.
 */
export const accommodationLines = (stay: Stay, nights: Night[]): InvoiceLine[] => {
  const room = stay.roomNumber ? ` · hab. ${stay.roomNumber}` : "";
  const groups: { first: string; last: string; count: number; unitCents: number }[] = [];
  for (const night of nights) {
    const current = groups.at(-1);
    if (current && current.unitCents === night.amountCents) {
      current.last = night.date;
      current.count += 1;
    } else {
      groups.push({ first: night.date, last: night.date, count: 1, unitCents: night.amountCents });
    }
  }
  return groups.map((group) => ({
    description:
      group.count === 1
        ? `Alojamiento ${stay.typeName} (${stay.typeCode})${room} · noche del ${spanishDate(group.first)}`
        : `Alojamiento ${stay.typeName} (${stay.typeCode})${room} · noches del ${spanishDate(group.first)} al ${spanishDate(group.last)}`,
    quantity: group.count,
    unitCents: group.unitCents,
    totalCents: group.count * group.unitCents,
    taxRateBp: ACCOMMODATION_VAT_BP,
  }));
};

/** Base y cuota por tipo de IVA, sumando las líneas de cada tipo. */
export const taxBreakdown = (lines: Pick<InvoiceLine, "totalCents" | "taxRateBp">[]) => {
  const byRate = new Map<number, number>();
  for (const line of lines) {
    byRate.set(line.taxRateBp, (byRate.get(line.taxRateBp) ?? 0) + line.totalCents);
  }
  return [...byRate.entries()]
    .sort(([a], [b]) => b - a)
    .map(([rateBp, totalCents]) => ({ rateBp, ...splitVat(totalCents, rateBp) }));
};
