import type { InvoiceKind } from "@hostaria/shared";

/** «2026-12» → del 1 al último día del mes, para pedir las facturas de un mes. */
export const monthRange = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
};

/** El mes anterior o el siguiente: «2026-01» − 1 = «2025-12». */
export const shiftMonth = (month: string, delta: number) => {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Una fecha ISO como fecha local a mediodía: así ninguna zona horaria la mueve de día. */
export const isoToDate = (iso: string) => new Date(`${iso}T12:00:00`);

export const KIND_TONE: Record<InvoiceKind, "neutral" | "action" | "danger"> = {
  simplified: "neutral",
  complete: "action",
  rectifying: "danger",
};

export const pdfHref = (id: string) => `/api/invoices/${id}/pdf`;

export const exportHref = (from: string, to: string) =>
  `/api/invoices/export?${new URLSearchParams({ from, to })}`;
