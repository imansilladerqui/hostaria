"use client";

import type { FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { type ReservationInvoicesState, useReservationInvoices } from "../useReservationInvoices";
import { RectifyDialog } from "./rectifyDialog";

/** Capa 3 · las facturas de la reserva, en la columna de la derecha. */
export const InvoicesSection = ({ reservationId }: { reservationId: string }) => {
  const state = useReservationInvoices(reservationId);
  const { t } = useTranslation();
  if (!state.visible || state.loading) return null;
  return (
    <Section title={t("invoices.sectionTitle")}>
      {state.rows.length > 0 && (
        <ul className="flex flex-col">
          {state.rows.map((row) => (
            <li
              key={row.id}
              className="flex items-start gap-3 border-b border-line py-2.5 last:border-0"
            >
              <div className="mr-auto flex flex-col gap-0.5">
                <span className="font-semibold tabular-nums">{row.code}</span>
                <span className="text-xs text-muted">
                  {row.date}
                  {row.status && ` · ${row.status}`}
                </span>
                <span className="flex gap-3 text-xs font-semibold">
                  <a
                    href={row.pdf}
                    target="_blank"
                    rel="noopener"
                    className="text-action hover:underline"
                  >
                    PDF
                  </a>
                  {row.rectify && (
                    <button
                      type="button"
                      onClick={row.rectify}
                      className="cursor-pointer text-danger hover:underline"
                    >
                      {t("invoices.rectify.action")}
                    </button>
                  )}
                </span>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className={cn("font-semibold tabular-nums", row.negative && "text-danger")}>
                  {row.total}
                </span>
                <Badge tone={row.tone}>{row.kind}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}

      {state.changedAfterInvoice && (
        <p className="text-[13px] text-pending-ink">{t("invoices.changedAfterInvoice")}</p>
      )}

      {state.form ? (
        <RecipientForm state={state} />
      ) : (
        state.canIssue && (
          <div className="flex flex-col gap-2">
            {state.simplifiedAllowed && (
              <Button variant="primary" disabled={state.issuing} onClick={state.issueSimplified}>
                {t("invoices.issueSimplified", { amount: state.pendingLabel })}
              </Button>
            )}
            <Button
              variant={state.simplifiedAllowed ? "secondary" : "primary"}
              disabled={state.issuing}
              onClick={state.openComplete}
            >
              {t("invoices.issueComplete", { amount: state.pendingLabel })}
            </Button>
            {state.hint && <p className="text-xs text-muted">{state.hint}</p>}
          </div>
        )
      )}

      {state.rows.length === 0 && !state.canIssue && !state.form && (
        <p className="text-[13px] text-muted">{t("invoices.nothingToInvoice")}</p>
      )}
      <RectifyDialog state={state.rectify} />
    </Section>
  );
};

const RecipientForm = ({ state }: { state: ReservationInvoicesState }) => {
  const { t } = useTranslation();
  const form = state.form;
  if (!form) return null;
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    if (!form.submit()) {
      requestAnimationFrame(() =>
        element.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
    }
  };
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      onKeyDown={(event) => {
        if (event.key === "Escape") form.close();
      }}
      className="flex flex-col gap-3"
    >
      <Field label={t("invoices.form.name")} error={form.errors.name}>
        <Input
          autoFocus
          value={form.values.name}
          onChange={(event) => form.set("name", event.target.value)}
        />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3">
        <Field label={t("invoices.form.taxId")} error={form.errors.taxId}>
          <Input
            autoComplete="off"
            value={form.values.taxId}
            onChange={(event) => form.set("taxId", event.target.value)}
          />
        </Field>
        <Field label={t("invoices.form.country")} error={form.errors.country}>
          <Input
            maxLength={2}
            className="uppercase"
            value={form.values.country}
            onChange={(event) => form.set("country", event.target.value)}
          />
        </Field>
      </div>
      <Field label={t("invoices.form.address")} error={form.errors.address}>
        <Input
          value={form.values.address}
          onChange={(event) => form.set("address", event.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={state.issuing}>
          {t("invoices.form.submit")}
        </Button>
        <Button type="button" variant="ghost" onClick={form.close}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
};
