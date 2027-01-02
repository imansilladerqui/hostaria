import { createTranslator } from "next-intl";
import type { T } from "@/lib/i18n";
import { messagesFor } from "@/lib/messages";

/** The app's own English, for what is tested without a screen. */
export const english = createTranslator({ locale: "en", messages: messagesFor("en") });
export const t = english as unknown as T;
