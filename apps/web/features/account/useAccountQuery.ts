import { meSchema, type UserLocale } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useMeQuery } from "@/features/session/useMeQuery";
import { api } from "@/lib/api";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · lo que el usuario cambia de sí mismo: `PATCH /auth/me`. */
export const useUpdateLocale = () => {
  const client = useQueryClient();
  const { t, setLocale } = useTranslation();
  return useMutation({
    meta: {
      action: "account_saved",
      success: (data) =>
        t("account.language.saved", {
          language: t(`language.${meSchema.parse(data).user.locale ?? "es"}`),
        }),
    },
    mutationFn: (locale: UserLocale) =>
      api("/auth/me", { method: "PATCH", body: { locale }, schema: meSchema }),
    onSuccess: (me) => {
      client.setQueryData(["me"], me);
      // Ya guardado (y con la cookie nueva de la API): se recarga en el idioma elegido.
      if (me.user.locale) setLocale(me.user.locale);
    },
  });
};

/** Nombre y apellidos: lo que se enseña en el panel y queda en los registros. */
export const useUpdateName = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "account_saved", success: () => t("account.profile.saved") },
    mutationFn: (input: { firstName: string; lastName: string }) =>
      api("/auth/me", { method: "PATCH", body: input, schema: meSchema }),
    onSuccess: (me) => client.setQueryData(["me"], me),
  });
};

/**
 * Si el idioma guardado en tu usuario no es el de este navegador (lo cambiaste en otro, o
 * la cookie se borró), manda el del usuario: la base es la verdad, la cookie solo una copia.
 */
export const useUserLocaleSync = () => {
  const { data } = useMeQuery();
  const { locale, setLocale } = useTranslation();
  const saved = data?.user.locale;
  useEffect(() => {
    if (saved && saved !== locale) setLocale(saved);
  }, [saved, locale, setLocale]);
};
