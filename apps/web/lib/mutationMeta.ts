import type { AnalyticsAction } from "./analytics";

/**
 * Contrato de toda acción (mutación) del panel: debe decir qué mensaje de éxito enseña,
 * construido con la respuesta del backend. TypeScript obliga a rellenarlo en cada `useMutation`,
 * así ninguna acción se queda sin confirmar.
 */
type MutationFeedback = {
  /** Texto del snackbar verde, a partir de lo que devolvió la API. */
  success: (data: unknown) => string;
  /** Qué acción de negocio se mide en la analítica (sin datos personales). */
  action: AnalyticsAction;
};

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: MutationFeedback;
  }
}
