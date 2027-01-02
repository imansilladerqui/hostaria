import ds from "./locales/ds.json" with { type: "json" };

export type Language = "en" | "es";

const inLanguage = (language: Language) =>
  Object.fromEntries(Object.entries(ds).map(([key, text]) => [key, text[language]]));

/** The design system's own texts, for the app to give to its provider under `ds`. */
export const designMessages = { en: inLanguage("en"), es: inLanguage("es") };
