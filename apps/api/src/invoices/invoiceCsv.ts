import type { InvoiceSummary } from "@hostaria/shared";
import { spanishDate } from "./invoiceLines.js";

const KIND = { simplified: "Simplificada", complete: "Completa", rectifying: "Rectificativa" };

/** 1234,56: coma decimal y sin separador de miles, como lo espera el Excel en castellano. */
const amount = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** Comillas solo si hace falta, y las comillas de dentro, dobladas (RFC 4180). */
const cell = (value: string) => (/[;"\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/**
 * Un texto que escribió una persona (o un portal) no puede empezar por «=», «+», «-» o «@»:
 * Excel lo ejecutaría como fórmula al abrir el CSV («=HYPERLINK(...)» en el nombre del
 * cliente). Con un apóstrofo delante se ve como texto. Solo a textos: un importe negativo de
 * una rectificativa tiene que seguir siendo un número.
 */
const text = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

/**
 * El libro de facturas emitidas, para la gestoría: una fila por factura y tipo de IVA (si una
 * factura tuviera dos tipos, sale en dos filas, como en el modelo 303).
 * Separador «;» y BOM: el Excel en castellano lo abre bien con doble clic.
 */
export const invoicesCsv = (
  entries: {
    summary: InvoiceSummary;
    taxes: { rateBp: number; baseCents: number; taxCents: number }[];
  }[],
) => {
  const header = [
    "Fecha",
    "Factura",
    "Tipo",
    "Rectifica a",
    "NIF destinatario",
    "Destinatario",
    "Reserva",
    "Base imponible",
    "Tipo IVA (%)",
    "Cuota IVA",
    "Total",
  ];
  const rows = entries.flatMap(({ summary, taxes }) =>
    taxes.map((tax) => [
      spanishDate(summary.issueDate),
      summary.code,
      KIND[summary.kind],
      summary.rectifies?.code ?? "",
      text(summary.recipientTaxId ?? ""),
      text(summary.recipientName ?? ""),
      summary.reservationCode,
      amount(tax.baseCents),
      amount(tax.rateBp),
      amount(tax.taxCents),
      amount(tax.baseCents + tax.taxCents),
    ]),
  );
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
};
