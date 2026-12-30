import type { AiAction, AiActionStatus } from "@hostaria/shared";
import { useState } from "react";
import { useTranslation } from "@/lib/useTranslation";
import { useAiActionsQuery } from "./useAiQuery";

export const TONE: Record<AiActionStatus, "ok" | "pending" | "danger" | "neutral"> = {
  proposed: "pending",
  executed: "ok",
  rejected: "neutral",
  failed: "danger",
  expired: "neutral",
};

/** Una propuesta que nadie decidió y ya pasó su plazo se enseña como caducada. */
export const withExpiry = (action: AiAction): AiAction =>
  action.status === "proposed" && new Date(action.expiresAt) < new Date()
    ? { ...action, status: "expired" }
    : action;

/**
 * Capa 2 · el registro de lo que se pidió a la IA (chat y revisiones): quién lo pidió, qué propuso y quién
 * lo decidió. Es la parte visible de la tabla de auditoría `ai_actions`.
 */
const PAGE = 5;

export const useAiHistory = () => {
  const { t, intl } = useTranslation();
  const query = useAiActionsQuery();
  // Las últimas cinco; «Ver más» enseña cinco más. El detalle largo va recortado a dos líneas.
  const [shown, setShown] = useState(PAGE);
  const all = query.data ?? [];
  const time = (iso: string) =>
    new Intl.DateTimeFormat(intl, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  return {
    hasMore: all.length > shown,
    showMore: () => setShown((current) => current + PAGE),
    entries: all
      .slice(0, shown)
      .map(withExpiry)
      .map((action: AiAction) => ({
        id: action.id,
        prompt: action.prompt,
        detail: action.error ?? action.calls.map((call) => call.summary).join(" · "),
        status: t(`assistant.status.${action.status}`),
        tone: TONE[action.status],
        meta: [
          action.createdBy,
          time(action.createdAt),
          action.decidedBy && action.decidedBy !== action.createdBy
            ? t("assistant.decidedBy", { name: action.decidedBy })
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
  };
};
