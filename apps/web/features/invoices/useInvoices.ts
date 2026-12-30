import type { InvoiceSummary } from "@hostaria/shared";
import { useState } from "react";
import { useSession } from "@/features/session/useSession";
import { money } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { exportHref, isoToDate, KIND_TONE, monthRange, pdfHref, shiftMonth } from "./invoices";
import { useInvoicesQuery } from "./useInvoicesQuery";
import { useRectifyDialog } from "./useRectifyDialog";

const thisMonth = () =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit" }).format(new Date());

/** Capa 2 · la pantalla de Facturas: las del mes, su total y el CSV para la gestoría. */
export const useInvoices = () => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const [month, setMonth] = useState(thisMonth);
  const range = monthRange(month);
  const query = useInvoicesQuery(range, { enabled: session.canEditReservations });
  const rectify = useRectifyDialog();
  const list = query.data ?? [];
  const fmt = (cents: number) => money(cents, list[0]?.currency ?? "EUR", intl);
  const dateLabel = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short" });

  const status = (invoice: InvoiceSummary) =>
    invoice.rectifiedBy
      ? t("invoices.rectifiedBy", { code: invoice.rectifiedBy.code })
      : invoice.rectifies
        ? t("invoices.rectifies", { code: invoice.rectifies.code })
        : null;

  return {
    loading: query.isPending,
    monthLabel: new Intl.DateTimeFormat(intl, { month: "long", year: "numeric" }).format(
      isoToDate(range.from),
    ),
    previous: () => setMonth(shiftMonth(month, -1)),
    next: () => setMonth(shiftMonth(month, 1)),
    isCurrentMonth: month === thisMonth(),
    exportHref: exportHref(range.from, range.to),
    summary:
      list.length === 0
        ? null
        : t("invoices.monthTotal", {
            count: list.length,
            total: fmt(list.reduce((sum, invoice) => sum + invoice.totalCents, 0)),
          }),
    rows: list.map((invoice) => ({
      id: invoice.id,
      code: invoice.code,
      date: dateLabel.format(isoToDate(invoice.issueDate)),
      kind: t(`invoices.kind.${invoice.kind}`),
      tone: KIND_TONE[invoice.kind],
      recipient: invoice.recipientName ?? t("invoices.finalCustomer"),
      taxId: invoice.recipientTaxId,
      reservation: { label: invoice.reservationCode, href: `/reservas/${invoice.reservationId}` },
      total: fmt(invoice.totalCents),
      negative: invoice.totalCents < 0,
      status: status(invoice),
      pdf: pdfHref(invoice.id),
      // Solo dirección rectifica, y solo lo que aún vale: ni rectificativas ni ya rectificadas.
      rectify:
        session.canEditSettings && invoice.kind !== "rectifying" && !invoice.rectifiedBy
          ? () => rectify.open(invoice)
          : null,
    })),
    rectify,
  };
};
