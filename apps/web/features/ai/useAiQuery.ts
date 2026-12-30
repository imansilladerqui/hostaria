import {
  type AiAction,
  type ApplyImportInput,
  aiActionSchema,
  applyImportResultSchema,
  type DraftRequest,
  type ImportCheck,
  type ImportPreview,
  type ImportResult,
  type ImportRow,
  importCheckSchema,
  importPreviewSchema,
  importResultSchema,
  messageDraftSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ApiError, api } from "@/lib/api";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/**
 * Capa 1 · la IA del hotel. Pedir una propuesta no cambia nada: solo confirmar
 * ejecuta, y entonces se refresca todo lo que pudo cambiar.
 */

const actionsQuery = defineQuery({
  key: () => ["ai-actions"],
  fetch: () => api("/ai/actions", { schema: z.array(aiActionSchema) }),
});

export const useAiActionsQuery = <T = AiAction[]>(options?: QueryOptions<AiAction[], T>) =>
  useApiQuery(actionsQuery, undefined, options);

const useAfterAiAction = () => {
  const client = useQueryClient();
  return () =>
    Promise.all(
      ["ai-actions", "planning", "reservations", "rates", "channel"].map((scope) =>
        client.invalidateQueries({ queryKey: [scope] }),
      ),
    );
};

export const useConfirmAiAction = () => {
  const { t } = useTranslation();
  const after = useAfterAiAction();
  return useMutation({
    meta: { action: "ai_action_confirmed", success: () => t("assistant.toast.done") },
    /**
     * Si al ejecutar algo ya no cuadra, la API responde 200 con la propuesta «failed» y el motivo
     * (así queda apuntado). Para quien confirma es un error: se convierte en uno y sale en rojo.
     */
    mutationFn: async ({ id, secrets = {} }: { id: string; secrets?: Record<string, string> }) => {
      const action = await api(`/ai/actions/${id}/confirm`, {
        method: "POST",
        body: { secrets },
        schema: aiActionSchema,
      });
      if (action.status === "expired") {
        throw new ApiError(409, { message: t("assistant.toast.expired") });
      }
      if (action.status !== "executed") {
        throw new ApiError(409, {
          message: t("assistant.toast.failed", { reason: action.error ?? "" }),
        });
      }
      return action;
    },
    onSettled: after,
  });
};

export const useRejectAiAction = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/ai/actions/${id}/reject`, { method: "POST", schema: aiActionSchema }),
    onSettled: () => client.invalidateQueries({ queryKey: ["ai-actions"] }),
  });
};

export const useDraftMessage = (reservationId: string) =>
  useMutation({
    mutationFn: (body: DraftRequest) =>
      api(`/ai/reservations/${reservationId}/draft`, {
        method: "POST",
        body,
        schema: messageDraftSchema,
      }),
  });

export const useImportPreview = () =>
  useMutation({
    mutationFn: (files: File[]): Promise<ImportPreview> => {
      const body = new FormData();
      for (const file of files) body.append("files", file);
      return api("/ai/import/preview", { method: "POST", body, schema: importPreviewSchema });
    },
  });

/** Lo que cambia al importar: reservas, Planning, huéspedes, habitaciones y la Bienvenida. */
const IMPORT_SCOPES = [
  "planning",
  "reservations",
  "channel",
  "onboarding",
  "guests",
  "rooms",
  "room-types",
];

/** Reimportar y revisar: los archivos comparados con lo que ya hay. No cambia nada. */
export const useImportCheck = () =>
  useMutation({
    mutationFn: (files: File[]): Promise<ImportCheck> => {
      const body = new FormData();
      for (const file of files) body.append("files", file);
      return api("/ai/import/check", { method: "POST", body, schema: importCheckSchema });
    },
  });

/** Aplica lo elegido en la revisión. */
export const useApplyImport = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: { action: "import_applied", success: () => t("reimport.applied") },
    mutationFn: (body: ApplyImportInput) =>
      api("/ai/import/apply", { method: "POST", body, schema: applyImportResultSchema }),
    onSettled: () =>
      Promise.all(IMPORT_SCOPES.map((scope) => client.invalidateQueries({ queryKey: [scope] }))),
  });
};

export const useImportReservations = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: {
      action: "reservations_imported",
      success: (data) => t("assistant.import.done", { count: (data as ImportResult).created }),
    },
    mutationFn: (rows: ImportRow[]) =>
      api("/ai/import", { method: "POST", body: { rows }, schema: importResultSchema }),
    onSettled: () =>
      Promise.all(
        // También la Bienvenida: el paso «Tus reservas actuales» se marca solo.
        IMPORT_SCOPES.map((scope) => client.invalidateQueries({ queryKey: [scope] })),
      ),
  });
};
