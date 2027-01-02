/** Mail is written in the reader's language; each template keeps its texts in a JSON beside it. */
export type Language = "en" | "es";

type Catalog = Record<string, Record<Language, string>>;

export const textsIn =
  <T extends Catalog>(catalog: T, language: Language) =>
  (key: keyof T & string, values: Record<string, string | number> = {}) =>
    (catalog[key]?.[language] ?? key).replace(/\{(\w+)\}/g, (hole, name) =>
      String(values[name] ?? hole),
    );

const LOCALES = { en: "en-GB", es: "es-ES" };

export const dayIn = (language: Language, date: string) =>
  new Intl.DateTimeFormat(LOCALES[language], { dateStyle: "full", timeZone: "UTC" }).format(
    new Date(date),
  );

export const moneyIn = (language: Language, currency: string, amount: number) =>
  new Intl.NumberFormat(LOCALES[language], { style: "currency", currency }).format(amount);

const SPANISH_SPEAKING =
  /^(es|esp|spain|españa|ar|argentina|mx|m[eé]xico|co|colombia|cl|chile|per[uú]|pe|uruguay|uy|paraguay|py|bolivia|bo|ecuador|ec|venezuela|ve|cuba|guatemala|honduras|nicaragua|costa rica|panam[aá]|el salvador|rep[uú]blica dominicana|dominican republic|puerto rico)$/i;

const HOTELS_IN_SPAIN = ["Europe/Madrid", "Atlantic/Canary", "Africa/Ceuta"];

/**
 * A guest has no account to choose in: their country says it, and without one, a hotel in Spain
 * writes in Spanish.
 */
export const guestLanguage = (country: string | null | undefined, timezone: string): Language => {
  if (country?.trim()) return SPANISH_SPEAKING.test(country.trim()) ? "es" : "en";
  return HOTELS_IN_SPAIN.includes(timezone) ? "es" : "en";
};
