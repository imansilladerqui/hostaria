"use client";

import { createContext, type ReactNode, use, useCallback, useMemo } from "react";
import {
  activeT,
  createTranslator,
  intlLocale,
  LOCALE_COOKIE,
  type Locale,
  type Messages,
  setActiveTranslator,
  type Translate,
} from "./i18n";

/**
 * El idioma dentro de React. El diccionario y `translate` viven en `i18n.ts`; aquí solo está
 * el contexto, porque un módulo "use client" no puede dar funciones al servidor y porque un
 * idioma global en el módulo mezclaría idiomas entre personas durante el render del servidor.
 */
type I18n = { locale: Locale; t: Translate; intl: string };

const I18nContext = createContext<I18n>({
  locale: "es",
  // Sin proveedor, el traductor activo (en los tests, el castellano de la migración).
  t: activeT,
  intl: intlLocale("es"),
});

export const I18nProvider = ({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages;
  children: ReactNode;
}) => {
  const value = useMemo(
    () => ({ locale, t: createTranslator(locale, messages), intl: intlLocale(locale) }),
    [locale, messages],
  );
  // Para lo que vive fuera de React (los avisos de la caché de mutaciones).
  if (typeof window !== "undefined") setActiveTranslator(value.t);
  return <I18nContext value={value}>{children}</I18nContext>;
};

/**
 * `const { t } = useTranslation();` y luego `t("nav.overview")`.
 * `setLocale` guarda el idioma en una cookie (la lee el servidor) y recarga la página.
 */
export const useTranslation = () => {
  const context = use(I18nContext);
  const setLocale = useCallback(
    (next: Locale) => {
      if (next === context.locale) return;
      // biome-ignore lint/suspicious/noDocumentCookie: una cookie simple de preferencia, sin datos sensibles.
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      // Recarga entera y no router.refresh(): cambiar de idioma es raro, y así también se
      // rehacen el <html lang> y los títulos de pestaña que pinta el servidor.
      window.location.reload();
    },
    [context.locale],
  );
  return { ...context, setLocale };
};
