import "server-only";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  createTranslator,
  LOCALE_COOKIE,
  type Locale,
  pickLocale,
  type TranslationKey,
} from "./i18n";
import { getMessages } from "./messages";

/** El idioma de esta petición: el que la persona eligió en Mi cuenta; si no, castellano. */
export const getLocale = async (): Promise<Locale> => {
  const cookieStore = await cookies();
  return pickLocale(cookieStore.get(LOCALE_COOKIE)?.value);
};

/** El `t` del servidor, para metadatos y componentes de servidor. */
export const getTranslator = async () => {
  const locale = await getLocale();
  return createTranslator(locale, await getMessages(locale));
};

/**
 * El título de la pestaña: el nombre de la pantalla en la que está la persona. La plantilla
 * del layout le añade « · hostar.ia».
 */
export const pageMetadata = (key: TranslationKey) => async (): Promise<Metadata> => ({
  title: (await getTranslator())(key),
});
