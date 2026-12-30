"use client";

import { type FormEvent, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { Select, Textarea } from "@/components/ui/select";
import { useTranslation } from "@/lib/useTranslation";
import type { NewReservationState } from "../useNewReservation";

/**
 * Capa 3 · panel lateral con el formulario. El panel (portal, `inert`, Esc, foco) es el
 * `Overlay` común: ver components/ui/overlay.tsx para por qué no es un `<dialog>` nativo.
 */
export const NewReservationDialog = ({
  form,
  onClose,
}: {
  form: NewReservationState;
  onClose: () => void;
}) => {
  const ref = useRef<HTMLFormElement>(null);
  const { t } = useTranslation();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.submit()) {
      // Lleva el foco al primer campo con error para que se vea y se lea.
      requestAnimationFrame(() =>
        ref.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
    }
  };

  const { values, errors, set } = form;

  return (
    <Overlay
      open={form.open}
      onClose={onClose}
      title={t("common.newReservation")}
      ready={!form.loading}
      footer={
        <>
          <div aria-live="polite" className="min-h-12">
            {form.blocker ? (
              <p role="alert" className="text-danger">
                {form.blocker}
              </p>
            ) : form.quote ? (
              <div className="flex items-end justify-between gap-4">
                <details className="text-[13px] text-subtle">
                  <summary className="cursor-pointer">
                    {t("newRes.nightsAverage", { count: form.nights, price: form.quote.perNight })}
                  </summary>
                  <ul className="mt-1">
                    {form.quote.nightly.map((night) => (
                      <li key={night.date}>
                        {night.date}: {night.amount}
                      </li>
                    ))}
                  </ul>
                </details>
                <span className="text-right">
                  <span className="block text-[13px] text-muted">{t("newRes.total")}</span>
                  <span className="font-display text-2xl font-semibold">{form.quote.total}</span>
                </span>
              </div>
            ) : (
              <p className="text-muted">
                {form.quoteLoading ? t("detail.calculating") : t("newRes.pickToPrice")}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button onClick={onClose}>{t("common.cancel")}</Button>
            <Button
              type="submit"
              form="new-reservation-form"
              variant="primary"
              className="ml-auto"
              disabled={form.submitting}
            >
              {form.submitting ? t("newRes.creating") : t("newRes.create")}
            </Button>
          </div>
        </>
      }
    >
      <form
        id="new-reservation-form"
        ref={ref}
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-6"
      >
        {form.loading ? (
          <Loading label={t("newRes.preparing")} />
        ) : (
          <>
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-2 font-semibold">{t("detail.stay")}</legend>
              <Field label={t("reservations.col.checkIn")} error={errors.checkIn}>
                <Input
                  type="date"
                  value={values.checkIn}
                  onChange={(event) => set("checkIn", event.target.value)}
                />
              </Field>
              <Field
                label={t("reservations.col.checkOut")}
                error={errors.checkOut}
                hint={form.nights > 0 ? t("planning.nights", { count: form.nights }) : undefined}
              >
                <Input
                  type="date"
                  value={values.checkOut}
                  min={values.checkIn}
                  onChange={(event) => set("checkOut", event.target.value)}
                />
              </Field>
            </fieldset>

            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-2 font-semibold">{t("newRes.roomAndRate")}</legend>
              <Field label={t("detail.roomType")} error={errors.roomTypeId} className="col-span-2">
                <Select
                  value={values.roomTypeId}
                  onChange={(event) => set("roomTypeId", event.target.value)}
                >
                  <option value="">{t("newRes.pickType")}</option>
                  {form.typeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("reservations.col.room")} hint={t("newRes.roomHint")}>
                <Select
                  value={values.roomId}
                  disabled={!values.roomTypeId}
                  onChange={(event) => set("roomId", event.target.value)}
                >
                  <option value="">{t("reservations.unassigned")}</option>
                  {form.roomOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("newRes.rate")} error={errors.ratePlanId}>
                <Select
                  value={values.ratePlanId}
                  onChange={(event) => set("ratePlanId", event.target.value)}
                >
                  {form.planOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("detail.adults")} error={errors.adults}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={values.adults}
                  onChange={(event) => set("adults", Number(event.target.value))}
                />
              </Field>
              <Field label={t("detail.children")} error={errors.children}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={12}
                  value={values.children}
                  onChange={(event) => set("children", Number(event.target.value))}
                />
              </Field>
            </fieldset>

            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-2 font-semibold">{t("detail.guest")}</legend>
              <Field label={t("detail.fullName")} error={errors.guestName} className="col-span-2">
                <Input
                  autoComplete="off"
                  value={values.guestName}
                  onChange={(event) => set("guestName", event.target.value)}
                />
              </Field>
              <Field
                label={t("common.email")}
                error={errors.guestEmail}
                hint={t("common.optional")}
              >
                <Input
                  type="email"
                  autoComplete="off"
                  value={values.guestEmail}
                  onChange={(event) => set("guestEmail", event.target.value)}
                />
              </Field>
              <Field
                label={t("common.phone")}
                error={errors.guestPhone}
                hint={t("common.optional")}
              >
                <Input
                  type="tel"
                  autoComplete="off"
                  value={values.guestPhone}
                  onChange={(event) => set("guestPhone", event.target.value)}
                />
              </Field>
              <Field label={t("common.notes")} error={errors.notes} className="col-span-2">
                <Textarea
                  value={values.notes}
                  onChange={(event) => set("notes", event.target.value)}
                  placeholder={t("newRes.notesPlaceholder")}
                />
              </Field>
            </fieldset>
          </>
        )}
      </form>
    </Overlay>
  );
};
