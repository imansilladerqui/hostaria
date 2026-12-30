import {
  type TranslationLocale,
  type TranslationRow,
  translationRowSchema,
} from "@hostaria/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { api } from "@/lib/api";
import { useTranslation } from "@/lib/useTranslation";
import { refreshTranslations } from "./cacheActions";

const KEY = ["platform", "translations"];

/** Capa 1 · todos los textos, con el castellano y el inglés de cada clave. */
export const useTranslationsQuery = ({ enabled }: { enabled: boolean }) =>
  useQuery({
    queryKey: KEY,
    queryFn: () => api("/platform/translations", { schema: z.array(translationRowSchema) }),
    enabled,
  });

/** Tras un cambio: la web tira su copia de los textos y la pantalla se repinta con los nuevos. */
const useAfterChange = () => {
  const client = useQueryClient();
  const router = useRouter();
  return async () => {
    await refreshTranslations();
    router.refresh();
    await client.invalidateQueries({ queryKey: ["platform", "events"] });
  };
};

export const useSaveTranslation = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const after = useAfterChange();
  return useMutation({
    meta: { action: "platform_translation_saved", success: () => t("platform.translations.saved") },
    /** Solo los idiomas que cambiaron, uno detrás de otro. */
    mutationFn: async (input: {
      key: string;
      changes: { locale: TranslationLocale; text: string }[];
    }): Promise<TranslationRow | undefined> => {
      let row: TranslationRow | undefined;
      for (const change of input.changes)
        row = await api("/platform/translations", {
          method: "PUT",
          body: { key: input.key, ...change },
          schema: translationRowSchema,
        });
      return row;
    },
    onSuccess: async (row) => {
      if (row)
        client.setQueryData<TranslationRow[]>(KEY, (rows) =>
          rows?.map((entry) => (entry.key === row.key ? row : entry)),
        );
      await after();
    },
  });
};
