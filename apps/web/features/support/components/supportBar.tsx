"use client";

import { LifeBuoy, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/useTranslation";
import { useSupportBar } from "../useSupport";

/**
 * Capa 3 · la franja del modo soporte, arriba en todo el panel: que nunca se olvide que estás
 * dentro de un hotel que no es tuyo.
 */
export const SupportBar = () => {
  const state = useSupportBar();
  const { t } = useTranslation();
  if (!state.visible) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-control bg-[#1c2140] px-4 py-2.5 text-sm text-white"
    >
      <LifeBuoy aria-hidden className="size-4 shrink-0 text-[#8c98f2]" />
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">{t("support.bar", { hotel: state.hotelName })}</strong>{" "}
        <span className="text-[#c4c9e8]">{t("support.barHint")}</span>
      </span>
      <Button
        variant="ghost"
        className="h-8 shrink-0 px-3 text-sm text-white hover:bg-white/10"
        disabled={state.exiting}
        onClick={state.exit}
      >
        <LogOut aria-hidden size={15} />
        {t("support.exit")}
      </Button>
    </div>
  );
};
