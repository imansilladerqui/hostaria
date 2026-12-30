import { type AiReviewState, aiReviewStateSchema } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";

/**
 * Capa 1 · la revisión del hotel (lo que mejoraría la IA). Bajo «ai-actions»: al confirmar o
 * descartar una mejora, la tarjeta se refresca con las demás propuestas.
 */
const REVIEW_KEY = ["ai-actions", "review"] as const;

const reviewQuery = defineQuery({
  key: () => [...REVIEW_KEY],
  fetch: (): Promise<AiReviewState> => api("/ai/review", { schema: aiReviewStateSchema }),
  // La revisión sigue en el servidor tras contestar: se pregunta hasta que acabe.
  poll: (state) => (state?.running ? 3000 : false),
});

export const useReviewQuery = () => useApiQuery(reviewQuery, undefined);

/** Empieza la revisión y contesta al momento. Sin aviso verde: la tarjeta enseña el progreso. */
export const useRunReview = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (force: boolean) =>
      api("/ai/review", { method: "POST", body: { force }, schema: aiReviewStateSchema }),
    onSuccess: (state) => client.setQueryData(REVIEW_KEY, state),
  });
};
