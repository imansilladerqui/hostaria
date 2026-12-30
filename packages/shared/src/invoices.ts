import { z } from "zod";
import { isoDateSchema } from "./dates.js";

/**
 * Facturas (RD 1619/2012). Tres clases, cada una con su serie:
 * - simplificada (S): el antiguo ticket, sin datos del cliente, hasta 400 € con IVA;
 * - completa (F): con nombre, NIF y domicilio del destinatario;
 * - rectificativa (R): corrige otra, en negativo y con su referencia.
 */
export const INVOICE_KINDS = ["simplified", "complete", "rectifying"] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

export const INVOICE_SERIES: Record<InvoiceKind, string> = {
  simplified: "S",
  complete: "F",
  rectifying: "R",
};

/** Hasta aquí (IVA incluido) basta una simplificada (art. 4.1 del Reglamento de facturación). */
export const SIMPLIFIED_LIMIT_CENTS = 40_000;

/** IVA del alojamiento: tipo reducido del 10 %, en puntos básicos (1000 = 10,00 %). */
export const ACCOMMODATION_VAT_BP = 1000;

/** «F2026-0007»: serie, año y número correlativo con ceros delante. */
export const invoiceCode = (series: string, year: number, number: number) =>
  `${series}${year}-${String(number).padStart(4, "0")}`;

/**
 * Base y cuota a partir del total con IVA, por tipo. Se calcula sobre el total (no línea a
 * línea) para que base + cuota sumen siempre el total, al céntimo.
 */
export const splitVat = (totalCents: number, rateBp: number) => {
  const baseCents = Math.round((totalCents * 10_000) / (10_000 + rateBp));
  return { baseCents, taxCents: totalCents - baseCents };
};

export const invoiceLineSchema = z.object({
  description: z.string(),
  quantity: z.number().int(),
  unitCents: z.number().int(),
  totalCents: z.number().int(),
  taxRateBp: z.number().int(),
});
export type InvoiceLine = z.infer<typeof invoiceLineSchema>;

export const invoicePartySchema = z.object({
  name: z.string(),
  taxId: z.string().nullable(),
  address: z.string().nullable(),
  country: z.string().nullable(),
});
export type InvoiceParty = z.infer<typeof invoicePartySchema>;

export const invoiceSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  kind: z.enum(INVOICE_KINDS),
  issueDate: isoDateSchema,
  reservationId: z.uuid(),
  reservationCode: z.string(),
  issuer: invoicePartySchema,
  /** El destinatario: null en las simplificadas sin datos del cliente. */
  recipient: invoicePartySchema.nullable(),
  lines: z.array(invoiceLineSchema),
  /** Base y cuota por tipo de IVA. */
  taxes: z.array(
    z.object({ rateBp: z.number().int(), baseCents: z.number().int(), taxCents: z.number().int() }),
  ),
  baseCents: z.number().int(),
  taxCents: z.number().int(),
  totalCents: z.number().int(),
  currency: z.string().length(3),
  /** En una rectificativa: la factura que corrige y por qué. */
  rectifies: z.object({ id: z.uuid(), code: z.string() }).nullable(),
  reason: z.string().nullable(),
  /** En una factura corregida: la rectificativa que la anula. */
  rectifiedBy: z.object({ id: z.uuid(), code: z.string() }).nullable(),
});
export type Invoice = z.infer<typeof invoiceSchema>;

export const invoiceSummarySchema = invoiceSchema
  .pick({
    id: true,
    code: true,
    kind: true,
    issueDate: true,
    reservationId: true,
    reservationCode: true,
    totalCents: true,
    currency: true,
    rectifies: true,
    rectifiedBy: true,
  })
  .extend({ recipientName: z.string().nullable(), recipientTaxId: z.string().nullable() });
export type InvoiceSummary = z.infer<typeof invoiceSummarySchema>;

/** Lo que se puede facturar de una reserva ahora mismo, para pintar los botones. */
export const reservationInvoicesSchema = z.object({
  invoices: z.array(invoiceSummarySchema),
  /** Lo que queda por facturar: el total de la reserva menos lo facturado neto. */
  pendingCents: z.number().int(),
  simplifiedAllowed: z.boolean(),
  /** El nombre del titular, para proponerlo como destinatario de la completa. */
  guestName: z.string(),
});
export type ReservationInvoices = z.infer<typeof reservationInvoicesSchema>;

const text = (max: number) => z.string().trim().min(2).max(max);

export const invoiceRecipientSchema = z.object({
  name: text(200),
  /** NIF, NIE o el número fiscal de otro país. */
  taxId: z.string().trim().min(5).max(20),
  address: text(300),
  /** Código ISO 3166-1 alfa-2 (ES, FR…). */
  country: z.string().trim().toUpperCase().length(2),
});
export type InvoiceRecipient = z.infer<typeof invoiceRecipientSchema>;

export const issueInvoiceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("simplified") }),
  z.object({ kind: z.literal("complete"), recipient: invoiceRecipientSchema }),
]);
export type IssueInvoiceInput = z.infer<typeof issueInvoiceSchema>;

export const rectifyInvoiceSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export type RectifyInvoiceInput = z.infer<typeof rectifyInvoiceSchema>;

export const invoiceListQuerySchema = z.object({ from: isoDateSchema, to: isoDateSchema });
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;
