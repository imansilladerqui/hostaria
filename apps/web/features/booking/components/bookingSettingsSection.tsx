"use client";

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { useBookingSettings } from "../useBookingSettings";

/** Capa 3 · Ajustes → reserva online. Solo dirección. */
export const BookingSettingsSection = () => {
  const state = useBookingSettings(true);
  const { t } = useTranslation();
  if (!state.data) return null;
  const { payments, url } = state.data;
  return (
    <Section title={t("booking.settings.title")} description={t("booking.settings.description")}>
      <form
        noValidate
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          state.save();
        }}
      >
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <span>{t(`booking.payments.${payments}`)}</span>
          {payments !== "ready" && (
            <Button disabled={state.connecting} onClick={state.connect}>
              {t("booking.payments.connect")}
            </Button>
          )}
        </div>
        <Field
          label={t("booking.settings.slug")}
          hint={t("booking.settings.slugHint")}
          error={state.invalid.includes("slug") ? t("booking.settings.slugError") : undefined}
        >
          <Input
            name="slug"
            spellCheck={false}
            value={state.values.slug}
            onChange={(e) => state.set({ slug: e.target.value })}
          />
        </Field>
        <Field
          label={t("booking.settings.city")}
          error={state.invalid.includes("city") ? t("booking.required") : undefined}
        >
          <Input
            name="city"
            value={state.values.city}
            onChange={(e) => state.set({ city: e.target.value })}
          />
        </Field>
        <Checkbox
          className="md:col-span-2"
          label={t("booking.settings.enabled")}
          checked={state.values.enabled}
          onChange={(enabled) => state.set({ enabled })}
        />
        {url && state.data.enabled && payments === "ready" && (
          <p className="break-all md:col-span-2">
            {t("booking.settings.link")}{" "}
            <a className="font-semibold text-action hover:underline" href={url}>
              {url}
            </a>
          </p>
        )}
        <Button type="submit" variant="primary" className="w-fit" disabled={state.saving}>
          {state.saving ? t("common.saving") : t("booking.settings.save")}
        </Button>
      </form>
    </Section>
  );
};
