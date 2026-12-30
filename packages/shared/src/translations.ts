import { z } from "zod";
import { TRANSLATION_KEYS, TRANSLATION_LOCALES } from "./translationKeys.js";

export * from "./translationKeys.js";

const KEYS = new Set<string>(TRANSLATION_KEYS);
export const isTranslationKey = (key: string) => KEYS.has(key);

/** Un texto de cada idioma, como lo ve la consola. */
export const translationRowSchema = z.object({
  key: z.string(),
  es: z.string(),
  en: z.string(),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
  updatedBy: z.string().nullable(),
});
export type TranslationRow = z.infer<typeof translationRowSchema>;

export const updateTranslationSchema = z.object({
  key: z.string().max(200),
  locale: z.enum(TRANSLATION_LOCALES),
  text: z.string().max(4000),
});
export type UpdateTranslationInput = z.infer<typeof updateTranslationSchema>;

/** Las variables de un texto: `{count}`, `{name}`… ordenadas y sin repetir. */
export const placeholdersOf = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? ""))].sort();

export type TranslationProblem = "empty" | "placeholders" | "bold";

/**
 * ¿Se puede guardar este texto? Tiene que tener las mismas variables que el de referencia (el
 * otro idioma, o el texto de antes) y la negrita bien cerrada: un `**` suelto se vería tal cual.
 */
export const translationProblem = (text: string, reference: string): TranslationProblem | null => {
  if (!text.trim()) return "empty";
  if (placeholdersOf(text).join() !== placeholdersOf(reference).join()) return "placeholders";
  if ((text.match(/\*\*/g)?.length ?? 0) % 2) return "bold";
  return null;
};
