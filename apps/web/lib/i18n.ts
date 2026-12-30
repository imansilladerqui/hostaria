import { type RawTranslationKey, TRANSLATION_KEYS } from "@hostaria/shared";

/**
 * Los textos de hostar.ia: aquí solo está cómo se usan. Los textos viven en la base (tabla
 * `translations`) y se editan en la consola de la plataforma (/plataforma/traducciones); el
 * código solo conoce las claves (@hostaria/shared, TRANSLATION_KEYS), y TypeScript avisa si se
 * pide una que no existe.
 *
 * - Claves planas con puntos, agrupadas por pantalla: `reservations.list.title`.
 * - Variables entre llaves: `t("rates.saved", { count: 3 })` → «Precio guardado en 3 noches».
 * - Plurales con `_one` / `_other` y `count`: Intl.PluralRules elige la forma de cada idioma.
 * - Negrita con `**así**`: la pinta `rich()` (lib/rich.tsx).
 *
 * En React se usa con el hook `useTranslation()` (lib/useTranslation.tsx); en el servidor,
 * con `getTranslator()` (lib/locale.ts); en funciones puras, recibiendo `t` como parámetro.
 */

export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];
const DEFAULT_LOCALE: Locale = "es";
export const LOCALE_COOKIE = "hostaria_locale";

/** El locale de Intl para fechas, números y monedas. Inglés británico: fechas 22/12, euros. */
export const intlLocale = (locale: Locale) => (locale === "en" ? "en-GB" : "es-ES");

/** Los textos de un idioma, tal como llegan de la API: `{ clave: texto }`. */
export type Messages = Record<string, string>;

type PluralBase<K> = K extends `${infer B}_one` ? B : K extends `${infer B}_other` ? B : K;
export type TranslationKey = PluralBase<RawTranslationKey>;
export type Vars = Record<string, string | number>;
export type Translate = (key: TranslationKey, vars?: Vars) => string;

const KEYS = new Set<string>(TRANSLATION_KEYS);

const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** ¿Existe esta clave? Para textos que llegan de fuera (códigos de error de la API). */
export const hasKey = (key: string): key is TranslationKey =>
  KEYS.has(key) || KEYS.has(`${key}_other`);

const translate = (locale: Locale, messages: Messages, key: TranslationKey, vars?: Vars) => {
  let text: string | undefined;
  if (typeof vars?.count === "number") {
    const form = new Intl.PluralRules(intlLocale(locale)).select(vars.count);
    text = messages[`${key}_${form}`] ?? messages[`${key}_other`];
  }
  // Sin texto (la API no contestó), la clave: se ve qué falta en vez de un hueco.
  text ??= messages[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
};

export const createTranslator =
  (locale: Locale, messages: Messages = {}): Translate =>
  (key, vars) =>
    translate(locale, messages, key, vars);

/** Los textos del panel: todos menos los de la landing, que solo pinta el servidor. */
export const panelMessages = (messages: Messages): Messages =>
  Object.fromEntries(Object.entries(messages).filter(([key]) => !key.startsWith("landing.")));

/**
 * El idioma que eligió la persona en Mi cuenta (cookie); si no eligió, castellano.
 * No se mira el idioma del navegador: el producto es en castellano por defecto.
 */
export const pickLocale = (cookie: string | undefined): Locale =>
  isLocale(cookie) ? cookie : DEFAULT_LOCALE;

/**
 * El traductor activo para lo que vive fuera de React (los avisos de la caché de mutaciones).
 * Solo en el navegador, donde hay una persona y un idioma: el servidor nunca lo usa.
 */
let activeTranslator: Translate = createTranslator(DEFAULT_LOCALE);
export const setActiveTranslator = (t: Translate) => {
  activeTranslator = t;
};
export const activeT: Translate = (key, vars) => activeTranslator(key, vars);
