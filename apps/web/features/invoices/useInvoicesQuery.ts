import {
  type Invoice,
  type InvoiceSummary,
  type IssueInvoiceInput,
  invoiceSchema,
  invoiceSummarySchema,
  type RectifyInvoiceInput,
  type ReservationInvoices,
  reservationInvoicesSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/api";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · facturas del mes, las de una reserva, emitir y rectificar. */

const invoicesQuery = defineQuery({
  key: ({ from, to }: { from: string; to: string }) => ["invoices", "list", from, to],
  fetch: ({ from, to }) =>
    api(`/invoices?${new URLSearchParams({ from, to })}`, {
      schema: z.array(invoiceSummarySchema),
    }),
});

export const useInvoicesQuery = <T = InvoiceSummary[]>(
  range: { from: string; to: string },
  options?: QueryOptions<InvoiceSummary[], T>,
) => useApiQuery(invoicesQuery, range, options);

const reservationInvoicesQuery = defineQuery({
  key: (reservationId: string) => ["invoices", "reservation", reservationId],
  fetch: (reservationId) =>
    api(`/reservations/${reservationId}/invoices`, { schema: reservationInvoicesSchema }),
});

export const useReservationInvoicesQuery = <T = ReservationInvoices>(
  reservationId: string,
  options?: QueryOptions<ReservationInvoices, T>,
) => useApiQuery(reservationInvoicesQuery, reservationId, options);

/** Tras emitir o rectificar, todo lo de facturas se pide de nuevo: lista del mes y reserva. */
const useAfterInvoice = () => {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["invoices"] });
};

export const useIssueInvoice = (reservationId: string) => {
  const { t } = useTranslation();
  const refresh = useAfterInvoice();
  return useMutation({
    meta: {
      action: "invoice_issued",
      success: (data) => t("invoices.toast.issued", { code: (data as Invoice).code }),
    },
    mutationFn: (input: IssueInvoiceInput) =>
      api(`/reservations/${reservationId}/invoices`, {
        method: "POST",
        body: input,
        schema: invoiceSchema,
      }),
    onSuccess: refresh,
  });
};

export const useRectifyInvoice = () => {
  const { t } = useTranslation();
  const refresh = useAfterInvoice();
  return useMutation({
    meta: {
      action: "invoice_rectified",
      success: (data) => t("invoices.toast.rectified", { code: (data as Invoice).code }),
    },
    mutationFn: ({ id, ...body }: RectifyInvoiceInput & { id: string }) =>
      api(`/invoices/${id}/rectify`, { method: "POST", body, schema: invoiceSchema }),
    onSuccess: refresh,
  });
};
