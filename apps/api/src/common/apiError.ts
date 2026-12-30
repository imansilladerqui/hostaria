/**
 * El cuerpo de todo error de la API: un `code` estable y un `message` legible.
 *
 * Por qué los dos: el `message` (en castellano) sirve a quien lee la API a mano o los logs.
 * El `code` es el contrato con los clientes: el panel lo traduce al idioma de cada persona
 * (`errors.<code>` en apps/web/lib/i18n.ts). Cambiar la redacción no rompe nada; cambiar
 * un `code`, sí. Los datos extra (minutos, noches…) van como campos y sirven de variables.
 */
type ApiErrorBody = { code: string; message: string } & Record<string, unknown>;

export const apiError = (
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
): ApiErrorBody => ({ code, message, ...extra });
