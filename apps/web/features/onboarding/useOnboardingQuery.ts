import { type ImportRoomTypesInput, type Onboarding, onboardingSchema } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · el asistente de Bienvenida: qué pasos están hechos según los datos del hotel. */
const onboardingQuery = defineQuery({
  key: () => ["onboarding"],
  fetch: () => api("/onboarding", { schema: onboardingSchema }),
});

export const useOnboardingQuery = <T = Onboarding>(options?: QueryOptions<Onboarding, T>) =>
  useApiQuery(onboardingQuery, undefined, options);

/** Lo que cambia al crear tipos: el catálogo, sus precios y lo que se pinta en el planning. */
const TOUCHED = [
  "room-types",
  "rooms",
  "rate-plans",
  "cancellation-policies",
  "rates",
  "planning",
] as const;

/**
 * Crea los tipos que la IA encontró en el Excel: el hotel solo dice cuántas habitaciones tiene
 * de cada uno y a qué precio. Lo usa el asistente de importar, antes de revisar las filas.
 */
export const useImportRoomTypes = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "onboarding_rooms_added",
      success: (data) => {
        const { counts } = data as Onboarding;
        return t("assistant.import.typesCreated", { count: counts.rooms });
      },
    },
    mutationFn: (input: ImportRoomTypesInput) =>
      api("/onboarding/room-types", { method: "POST", body: input, schema: onboardingSchema }),
    onSuccess: (status) => {
      client.setQueryData(["onboarding"], status);
      return Promise.all(TOUCHED.map((scope) => client.invalidateQueries({ queryKey: [scope] })));
    },
  });
};

export const useCompleteOnboarding = () => {
  const client = useQueryClient();
  const router = useRouter();
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "onboarding_completed", success: () => t("welcome.finished") },
    mutationFn: () => api("/onboarding/complete", { method: "POST", schema: onboardingSchema }),
    onSuccess: async (status) => {
      client.setQueryData(["onboarding"], status);
      // La barra lateral deja de enseñar «Configura tu hotel»: lo lee de /auth/me.
      await client.invalidateQueries({ queryKey: ["me"] });
      router.push("/resumen");
    },
  });
};
