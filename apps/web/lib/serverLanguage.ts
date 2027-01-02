import { cookies, headers } from "next/headers";
import { createTranslator } from "next-intl";
import { LANGUAGE_COOKIE, languageOf } from "@/lib/language";
import { type Key, messagesFor } from "@/lib/messages";

/** What this request is answered in: the language chosen, else what the browser asks for. */
export const requestLanguage = async () =>
  languageOf(
    (await cookies()).get(LANGUAGE_COOKIE)?.value,
    (await headers()).get("accept-language") ?? "",
  );

/** Texts for what is written on the server, such as tab titles. */
export const serverTexts = async () => {
  const language = await requestLanguage();
  const translate = createTranslator({ locale: language, messages: messagesFor(language) });
  return (key: Key) => translate(key as never) as string;
};
