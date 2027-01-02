import type { Language } from "@hostaria/design-system";

export const LANGUAGE_COOKIE = "lang";

/** What the person chose, or else what their browser asks for. */
export const languageOf = (chosen: string | undefined, accepted = ""): Language => {
  const wanted = chosen ?? accepted;
  return wanted.toLowerCase().startsWith("es") ? "es" : "en";
};
