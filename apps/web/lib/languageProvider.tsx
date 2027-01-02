"use client";

import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";

/**
 * The texts of the chosen language, for everything below. From a client module it needs no
 * next-intl plugin: the server only passes what it picked.
 */
export const LanguageProvider = (props: ComponentProps<typeof NextIntlClientProvider>) => (
  <NextIntlClientProvider {...props} />
);
