"use client";

import { Megaphone } from "lucide-react";
import { useSession } from "@/features/session/useSession";
import { useTranslation } from "@/lib/useTranslation";

/** El aviso de la plataforma (Plataforma → Ajustes), arriba en todos los paneles. */
export const AnnouncementBar = () => {
  const { announcement } = useSession();
  const { t } = useTranslation();
  if (!announcement) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-control border border-pending-ink/20 bg-pending px-4 py-2.5 text-sm text-pending-ink"
    >
      <Megaphone aria-hidden className="size-4 shrink-0" />
      <span className="sr-only">{t("announcement.label")}: </span>
      {announcement}
    </div>
  );
};
