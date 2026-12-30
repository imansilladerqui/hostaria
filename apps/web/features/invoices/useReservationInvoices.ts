import { type InvoiceRecipient, invoiceRecipientSchema } from "@hostaria/shared";
import { useState } from "react";
import { useSession } from "@/features/session/useSession";
import { money, parseForm } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { isoToDate, KIND_TONE, pdfHref } from "./invoices";
import { useIssueInvoice, useReservationInvoicesQuery } from "./useInvoicesQuery";
import { useRectifyDialog } from "./useRectifyDialog";

type RecipientValues = Record<keyof InvoiceRecipient, string>;
type RecipientField = keyof RecipientValues;

/**
 * Capa 2 · facturas de una reserva. Un clic para la simplificada; la completa abre los datos
 * del cliente ya rellenados con el titular. Lo que la ley decide (el límite de 400 €), lo dice
 * la API: aquí solo se pinta.
 */
export const useReservationInvoices = (reservationId: string) => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const query = useReservationInvoicesQuery(reservationId, {
    enabled: session.canEditReservations,
  });
  const issue = useIssueInvoice(reservationId);
  const rectify = useRectifyDialog();
  const [recipient, setRecipient] = useState<RecipientValues | null>(null);
  const [tried, setTried] = useState(false);
  const data = query.data;
  const fmt = (cents: number) => money(cents, "EUR", intl);
  const dateLabel = new Intl.DateTimeFormat(intl, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const invoiced = (data?.invoices ?? []).reduce((sum, invoice) => sum + invoice.totalCents, 0);
  const live = invoiced !== 0;
  const parsed = recipient
    ? parseForm<typeof invoiceRecipientSchema, RecipientField>(
        invoiceRecipientSchema,
        recipient,
        {
          name: t("invoices.form.nameError"),
          taxId: t("invoices.form.taxIdError"),
          address: t("invoices.form.addressError"),
          country: t("invoices.form.countryError"),
        },
        t,
      )
    : null;

  const closeForm = () => {
    setRecipient(null);
    setTried(false);
  };

  return {
    visible: session.canEditReservations,
    loading: query.isPending,
    rows: (data?.invoices ?? []).map((invoice) => ({
      id: invoice.id,
      code: invoice.code,
      date: dateLabel.format(isoToDate(invoice.issueDate)),
      kind: t(`invoices.kind.${invoice.kind}`),
      tone: KIND_TONE[invoice.kind],
      total: fmt(invoice.totalCents),
      negative: invoice.totalCents < 0,
      status: invoice.rectifiedBy
        ? t("invoices.rectifiedBy", { code: invoice.rectifiedBy.code })
        : invoice.rectifies
          ? t("invoices.rectifies", { code: invoice.rectifies.code })
          : null,
      pdf: pdfHref(invoice.id),
      rectify:
        session.canEditSettings && invoice.kind !== "rectifying" && !invoice.rectifiedBy
          ? () => rectify.open(invoice)
          : null,
    })),
    // Se puede emitir si no hay factura viva y queda importe; si la reserva cambió después de
    // facturarla, hay que rectificar antes (la API diría `alreadyInvoiced`).
    canIssue: !live && (data?.pendingCents ?? 0) > 0,
    simplifiedAllowed: data?.simplifiedAllowed ?? false,
    pendingLabel: data ? fmt(data.pendingCents) : "",
    changedAfterInvoice: live && (data?.pendingCents ?? 0) !== 0,
    hint:
      data && !live && data.pendingCents > 0 && !data.simplifiedAllowed
        ? t("invoices.onlyComplete")
        : null,
    issuing: issue.isPending,
    issueSimplified: () => issue.mutate({ kind: "simplified" }),
    form: recipient && {
      values: recipient,
      errors: tried && parsed && !parsed.ok ? parsed.errors : {},
      set: (field: RecipientField, value: string) => setRecipient({ ...recipient, [field]: value }),
      close: closeForm,
      submit: () => {
        setTried(true);
        if (!parsed?.ok) return false;
        issue.mutate({ kind: "complete", recipient: parsed.data }, { onSuccess: closeForm });
        return true;
      },
    },
    openComplete: () =>
      setRecipient({ name: data?.guestName ?? "", taxId: "", address: "", country: "ES" }),
    rectify,
  };
};

export type ReservationInvoicesState = ReturnType<typeof useReservationInvoices>;
