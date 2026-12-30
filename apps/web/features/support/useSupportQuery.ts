import { type SupportAccess, supportAccessSchema } from "@hostaria/shared";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/**
 * Capa 1 · el modo soporte. Entrar y salir cambian de hotel la misma sesión: se recarga la
 * página entera para que no quede en caché nada del hotel de antes.
 */
export const useEnterSupport = () => {
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "platform_support_started",
      success: (data) => t("support.entered", { hotel: (data as { name: string }).name }),
    },
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      await api(`/platform/hotels/${id}/support`, { method: "POST" });
      return { name };
    },
    onSuccess: () => window.location.assign("/resumen"),
  });
};

export const useExitSupport = () => {
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "platform_support_ended", success: () => t("support.exited") },
    mutationFn: () => api("/platform/support", { method: "DELETE" }),
    onSuccess: () => window.location.assign("/plataforma/hoteles"),
  });
};

const accessesQuery = defineQuery({
  key: () => ["support-accesses"],
  fetch: (): Promise<SupportAccess[]> =>
    api("/support-accesses", { schema: z.array(supportAccessSchema) }),
});

/** Para Ajustes del hotel (dirección): quién de la plataforma entró y cuándo. */
export const useSupportAccessesQuery = (options: { enabled: boolean }) =>
  useApiQuery(accessesQuery, undefined, options);
