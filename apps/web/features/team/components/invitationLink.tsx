"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/useTranslation";

/**
 * El enlace recién creado, a la vista una sola vez: el correo ya salió, pero en un hotel
 * pequeño a veces es más rápido mandarlo por WhatsApp. Al cerrar, desaparece: no se guarda.
 */
export const InvitationLinkBox = ({
  sent,
  onClose,
}: {
  sent: { email: string; link: string };
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const copy = async () => {
    await navigator.clipboard.writeText(sent.link);
    toast.success(t("invitation.copied"));
  };
  return (
    <div className="flex flex-col gap-2 rounded-control border border-action/30 bg-action-tint px-4 py-3">
      <p className="font-semibold text-action-ink">
        {t("invitation.linkTitle", { email: sent.email })}
      </p>
      <p className="text-[13px] text-action-ink">{t("invitation.linkHelp")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={copy}>
          {t("invitation.copy")}
        </Button>
        <Button onClick={onClose}>{t("common.close")}</Button>
      </div>
    </div>
  );
};
