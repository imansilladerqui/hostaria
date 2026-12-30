/**
 * Los errores de validación propios (los `refine`) llevan, además del texto en castellano,
 * un `params.code` estable. La API devuelve el texto tal cual; el panel traduce el código
 * (`validation.<code>` en apps/web/lib/i18n.ts) al idioma de cada persona.
 */
export const atLeastOneField = {
  message: "Indica al menos un campo",
  params: { code: "atLeastOneField" },
};
