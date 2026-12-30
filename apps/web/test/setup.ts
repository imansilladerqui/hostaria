import { createTranslator, setActiveTranslator } from "@/lib/i18n";
import { testMessages } from "./messages";

// Lo que se pinta sin I18nProvider (hooks probados a solas) usa el castellano de la migración.
setActiveTranslator(createTranslator("es", testMessages.es));
