import { type TranslationLocale, translationProblem } from "@hostaria/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "@/lib/useTranslation";
import { useSaveTranslation, useTranslationsQuery } from "./useTranslationsQuery";

/** Con 1.600 textos, la tabla enseña los primeros que coinciden: se encuentra buscando. */
const SHOWN = 100;

/** Sin mayúsculas ni tildes: «situacion» encuentra «situación». */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Capa 2 · la pantalla «Traducciones» de la consola: buscar un texto, abrirlo y cambiar el
 * castellano y el inglés. Antes de guardar se comprueba lo mismo que comprueba la API.
 */
export const useTranslationsEditor = ({ enabled }: { enabled: boolean }) => {
  const { t } = useTranslation();
  const rows = useTranslationsQuery({ enabled });
  const save = useSaveTranslation();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<TranslationLocale, string>>>({});

  const needle = fold(search.trim());
  const matches = (rows.data ?? []).filter(
    (row) => !needle || [row.key, row.es, row.en].some((text) => fold(text).includes(needle)),
  );
  const open = rows.data?.find((row) => row.key === editing) ?? null;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!open) return;
    const data = new FormData(event.currentTarget);
    const next: Partial<Record<TranslationLocale, string>> = {};
    const changes: { locale: TranslationLocale; text: string }[] = [];
    for (const locale of ["es", "en"] as const) {
      const text = String(data.get(locale) ?? "");
      if (text === open[locale]) continue;
      const problem = translationProblem(text, open[locale]);
      if (problem) next[locale] = t(`errors.translation_${problem}`);
      else changes.push({ locale, text });
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    if (!changes.length) return setEditing(null);
    save.mutate({ key: open.key, changes }, { onSuccess: () => setEditing(null) });
  };

  return {
    loading: rows.isPending,
    search,
    setSearch,
    rows: matches.slice(0, SHOWN).map((row) => ({
      ...row,
      open: () => {
        setErrors({});
        setEditing(row.key);
      },
    })),
    hidden: Math.max(0, matches.length - SHOWN),
    editing: open && {
      key: open.key,
      es: open.es,
      en: open.en,
      variables: (open.es.match(/\{\w+\}/g) ?? []).join(" "),
      errors,
      saving: save.isPending,
      submit,
      close: () => setEditing(null),
    },
  };
};
