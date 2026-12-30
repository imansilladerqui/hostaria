import { useEffect, useRef } from "react";
import { errorMessage } from "@/lib/feedback";
import { useTranslation } from "@/lib/useTranslation";
import { TONE, withExpiry } from "./useAiHistory";
import { useRejectAiAction } from "./useAiQuery";
import { useReviewQuery, useRunReview } from "./useReviewQuery";
import { useTwoStepConfirm } from "./useTwoStepConfirm";

/**
 * Capa 2 · lo que mejoraría hostar.ia: al abrir la sección, si el hotel cambió desde la última
 * revisión (y pasó una hora, y quedan revisiones hoy), la IA vuelve a mirarlo sola; «Revisar ahora», cuando quieras.
 * Cada mejora se confirma o se descarta con un clic, como en el chat.
 */
export const useReview = () => {
  const { t, intl } = useTranslation();
  const query = useReviewQuery();
  const run = useRunReview();
  const confirm = useTwoStepConfirm();
  const reject = useRejectAiAction();
  const asked = useRef(false);
  const time = new Intl.DateTimeFormat(intl, { dateStyle: "short", timeStyle: "short" });

  // Una vez por visita: si toca, se revisa sola. El servidor decide si de verdad hace falta.
  const due = query.data?.due ?? false;
  const start = run.mutate;
  useEffect(() => {
    if (!due || asked.current) return;
    asked.current = true;
    start(false);
  }, [due, start]);

  const review = query.data?.review ?? null;
  const running = run.isPending || (query.data?.running ?? false);
  const reason = run.error ? errorMessage(run.error, t) : (query.data?.failed ?? null);
  return {
    loading: query.isPending,
    running,
    failed: reason && !running ? t("ai.review.failed", { reason }) : null,
    reviewedAt: review
      ? t("ai.review.when", { time: time.format(new Date(review.createdAt)) })
      : null,
    summary: review?.summary ?? null,
    never: !review && !running,
    empty: review !== null && review.suggestions.length === 0,
    run: () => run.mutate(true),
    suggestions: (review?.suggestions ?? []).map((suggestion) => {
      const action = withExpiry(suggestion.action);
      return {
        id: action.id,
        title: suggestion.title,
        why: suggestion.why,
        action: {
          changes: action.calls.map((call) => call.summary),
          status: t(`assistant.status.${action.status}`),
          tone: TONE[action.status],
          open: action.status === "proposed" && suggestion.canConfirm,
          busy: confirm.pending || reject.isPending,
          ...confirm.forProposal(action),
          reject: () => reject.mutate(action.id),
        },
      };
    }),
  };
};
