"use client";

import { Copy } from "lucide-react";
import { Spark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/ui/panel";
import { Select, Textarea } from "@/components/ui/select";
import { useTranslation } from "@/lib/useTranslation";
import { useMessageDraft } from "../useMessageDraft";

/** Capa 3 · redactar un mensaje al huésped con la IA del hotel, para copiarlo y enviarlo. */
export const MessageDraftSection = ({ reservationId }: { reservationId: string }) => {
  const state = useMessageDraft(reservationId);
  const { t } = useTranslation();
  if (!state.visible) return null;
  return (
    <Section title={t("assistant.draft.title")} description={t("assistant.draft.description")}>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("assistant.draft.purpose")} className="min-w-40 flex-1">
          <Select
            value={state.purpose}
            onChange={(event) => state.setPurpose(event.target.value as typeof state.purpose)}
          >
            {state.purposes.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("assistant.draft.language")}>
          <Select
            value={state.language}
            onChange={(event) => state.setLanguage(event.target.value as "es" | "en")}
          >
            <option value="es">Español</option>
            <option value="en">English</option>
          </Select>
        </Field>
        <Button onClick={state.write} disabled={state.writing}>
          <Spark size={14} />
          {state.writing ? t("assistant.draft.writing") : t("assistant.draft.write")}
        </Button>
      </div>
      {state.draft && (
        <div className="flex flex-col gap-3">
          <Field label={t("assistant.draft.subject")}>
            <Input
              value={state.draft.subject}
              onChange={(event) => state.edit("subject", event.target.value)}
            />
          </Field>
          <Field label={t("assistant.draft.body")}>
            <Textarea
              rows={9}
              value={state.draft.body}
              onChange={(event) => state.edit("body", event.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button variant="primary" onClick={state.copy}>
              <Copy aria-hidden="true" size={15} />
              {t("assistant.draft.copy")}
            </Button>
            <Button onClick={state.clear}>{t("assistant.draft.discard")}</Button>
          </div>
          <p className="text-xs text-muted">{t("assistant.draft.notSent")}</p>
        </div>
      )}
    </Section>
  );
};
