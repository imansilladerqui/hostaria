"use client";

import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Loading } from "@/components/ui/loading";
import { Empty, PageHeader, Section, Table } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { useInvoices } from "../useInvoices";
import { RectifyDialog } from "./rectifyDialog";

/** Capa 3 · Facturas. Solo pinta: lo que decide vive en useInvoices. */
export const InvoicesView = () => {
  const state = useInvoices();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("title.invoices")} subtitle={t("invoices.subtitle")} />
      <Section
        title={state.monthLabel}
        description={state.summary ?? undefined}
        className="[&_h2]:first-letter:uppercase"
        actions={
          <div className="flex items-center gap-2">
            <Button size="icon" aria-label={t("invoices.previousMonth")} onClick={state.previous}>
              <ChevronLeft size={18} aria-hidden="true" />
            </Button>
            <Button
              size="icon"
              aria-label={t("invoices.nextMonth")}
              disabled={state.isCurrentMonth}
              onClick={state.next}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </Button>
            {/* Un enlace, no un fetch: el navegador descarga el fichero con la sesión. */}
            <a href={state.exportHref} className={cn(buttonVariants(), "h-10")} download>
              <Download size={16} aria-hidden="true" />
              {t("invoices.export")}
            </a>
          </div>
        }
      >
        {state.loading ? (
          <Loading compact label={t("invoices.loading")} />
        ) : state.rows.length === 0 ? (
          <Empty>{t("invoices.empty")}</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("invoices.number")}</th>
                <th>{t("invoices.date")}</th>
                <th>{t("invoices.type")}</th>
                <th>{t("invoices.recipient")}</th>
                <th>{t("invoices.reservation")}</th>
                <th className="text-right">{t("invoices.total")}</th>
                <th>
                  <span className="sr-only">{t("common.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.rows.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap font-semibold tabular-nums">
                    {row.code}
                    {row.status && (
                      <span className="block text-xs font-normal text-muted">{row.status}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{row.date}</td>
                  <td>
                    <Badge tone={row.tone}>{row.kind}</Badge>
                  </td>
                  <td>
                    {row.recipient}
                    {row.taxId && <span className="block text-xs text-muted">{row.taxId}</span>}
                  </td>
                  <td className="whitespace-nowrap">
                    <Link href={row.reservation.href} className="text-action hover:underline">
                      {row.reservation.label}
                    </Link>
                  </td>
                  <td
                    className={cn(
                      "text-right font-semibold tabular-nums",
                      row.negative && "text-danger",
                    )}
                  >
                    {row.total}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <a
                      href={row.pdf}
                      target="_blank"
                      rel="noopener"
                      className="font-semibold text-action hover:underline"
                    >
                      PDF
                    </a>
                    {row.rectify && (
                      <button
                        type="button"
                        onClick={row.rectify}
                        className="ml-4 cursor-pointer font-semibold text-danger hover:underline"
                      >
                        {t("invoices.rectify.action")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
      <RectifyDialog state={state.rectify} />
    </>
  );
};
