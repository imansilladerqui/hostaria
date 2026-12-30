import type { z } from "zod";
import { hasKey, type Translate } from "./i18n";

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export type Parsed<T, K extends string> =
  { ok: true; data: T } | { ok: false; errors: FieldErrors<K> };

/**
 * Valida un formulario con el esquema compartido (el mismo que usa la API) y traduce cada
 * fallo a un mensaje para recepción. Los mensajes por defecto de Zod son técnicos; cada
 * campo usa el nuestro. Un `refine` del esquema trae un código propio (`params.code`), que
 * se traduce con `validation.<code>`.
 */
export const parseForm = <S extends z.ZodType, K extends string>(
  schema: S,
  input: unknown,
  messages: Partial<Record<K, string>>,
  t: Translate,
): Parsed<z.infer<S>, K> => {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const errors: FieldErrors<K> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? "") as K;
    if (errors[field]) continue;
    const params = issue.code === "custom" ? (issue.params as Record<string, string | number>) : {};
    const key = `validation.${params?.code}`;
    errors[field] = hasKey(key) ? t(key, params) : (messages[field] ?? t("common.checkField"));
  }
  return { ok: false, errors };
};

/** Euros escritos por una persona ("95", "95,50", "95.5") → céntimos enteros. */
export const eurosToCents = (value: string): number | null => {
  const normalized = value.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
};

/** Céntimos → el texto de un campo de precio, con el separador decimal del idioma. */
export const centsToEuros = (cents: number, intl = "es-ES") =>
  new Intl.NumberFormat(intl, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(cents / 100);

/** Un importe con su moneda en el formato del idioma: «95,00 €» o «€95.00». */
export const money = (cents: number, currency = "EUR", intl = "es-ES") =>
  new Intl.NumberFormat(intl, { style: "currency", currency }).format(cents / 100);

/** Lo mismo sin los céntimos cuando son cero: «95 €». */
export const wholeMoney = (cents: number, currency = "EUR", intl = "es-ES") =>
  new Intl.NumberFormat(intl, {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
