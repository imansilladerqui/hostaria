"use client";

import { useCallback } from "react";
import { useLocale as useIntlLocale, useTranslations } from "use-intl";
import ds from "./locales/ds.json" with { type: "json" };

/** The design system's own texts. */
export const useT = () => {
  const t = useTranslations("ds");
  return useCallback(
    (key: `ds.${keyof typeof ds}`, values?: Record<string, unknown>) =>
      t(key.slice("ds.".length), values as Record<string, string | number>),
    [t],
  );
};

/** For dates and numbers. */
export const useLocale = () => (useIntlLocale() === "es" ? "es-ES" : "en-GB");
