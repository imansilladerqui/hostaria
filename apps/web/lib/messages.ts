import "server-only";
import type { Locale, Messages } from "./i18n";

const API_URL = process.env.API_URL ?? "http://localhost:4001";

/** La etiqueta de la caché de los textos: guardar en la consola la vacía (updateTag). */
export const TRANSLATIONS_TAG = "translations";

/**
 * Los textos de un idioma, de la base. Se guardan en la caché de Next: la base no se consulta en
 * cada visita. Un cambio en la consola vacía la caché al momento; uno que llega por migración se
 * ve en menos de un minuto. Si la API no contesta se usa la última copia buena; sin ninguna, el
 * panel enseña las claves.
 */
export const getMessages = async (locale: Locale): Promise<Messages> => {
  try {
    const response = await fetch(`${API_URL}/api/translations/${locale}`, {
      next: { tags: [TRANSLATIONS_TAG], revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return {};
    return (await response.json()) as Messages;
  } catch {
    return {};
  }
};
