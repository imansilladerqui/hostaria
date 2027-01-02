"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { Key } from "./messages";

export type { Key };

/** For what is built outside a component. */
export type T = ReturnType<typeof useT>;

export const useT = () => {
  const t = useTranslations();
  return useCallback(
    (key: Key, values?: Record<string, unknown>) =>
      t(key, values as Record<string, string | number>),
    [t],
  );
};
