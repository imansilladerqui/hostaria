"use client";

import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { useTranslation } from "@/lib/useTranslation";
import type { RectifyDialogState } from "../useRectifyDialog";

/** Capa 3 · confirmar una rectificativa, con su motivo. */
export const RectifyDialog = ({ state }: { state: RectifyDialogState }) => {
  const { t } = useTranslation();
  return (
    <Confirm
      open={!!state.target}
      title={t("invoices.rectify.title", { code: state.target?.code ?? "" })}
      confirmLabel={t("invoices.rectify.confirm")}
      pending={state.pending}
      onConfirm={state.confirm}
      onClose={state.close}
    >
      <p className="mb-4">{t("invoices.rectify.body")}</p>
      <Field
        label={t("invoices.rectify.reason")}
        error={state.invalid ? t("invoices.rectify.reasonError") : undefined}
      >
        <Textarea
          value={state.reason}
          placeholder={t("invoices.rectify.reasonPlaceholder")}
          onChange={(event) => state.setReason(event.target.value)}
        />
      </Field>
    </Confirm>
  );
};
