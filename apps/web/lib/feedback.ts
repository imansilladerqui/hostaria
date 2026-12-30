import { ApiError } from "./api";
import { hasKey, type Translate, type Vars } from "./i18n";

type ErrorBody = {
  code?: string;
  issues?: { code?: string; [name: string]: unknown }[];
  [name: string]: unknown;
};

/** Los campos simples del cuerpo (minutos, máximo…) sirven de variables para la traducción. */
const varsOf = (source: Record<string, unknown>): Vars => {
  const vars: Vars = {};
  for (const [name, value] of Object.entries(source)) {
    if (typeof value === "string" || typeof value === "number") vars[name] = value;
  }
  // Los plurales se eligen con `count`: el primer número que traiga el error.
  const count = Object.values(vars).find((value) => typeof value === "number");
  if (count !== undefined && vars.count === undefined) vars.count = count;
  return vars;
};

/**
 * Qué decirle a la persona cuando una acción falla. Siempre el motivo del backend (es quien
 * conoce la regla), pero en su idioma: la API manda un `code` estable y aquí se traduce
 * (`errors.<code>`). Un código que el panel aún no conoce cae al texto de la API.
 * Solo si no hay respuesta (sin red, servidor caído) el texto lo pone el panel.
 */
export const errorMessage = (error: unknown, t: Translate): string => {
  if (error instanceof ApiError) {
    const body = (error.body ?? {}) as ErrorBody;
    const key = `errors.${body.code}`;
    // Un 5xx sin código conocido es nuestro servidor; con código (la IA del hotel falló), se dice.
    if (error.status >= 500 && !(body.code && hasKey(key))) return t("feedback.serverDown");
    const main = body.code && hasKey(key) ? t(key, varsOf(body)) : error.message;
    // Los 400 de validación traen el primer motivo aparte, también con su código.
    const issue = body.issues?.[0];
    const issueKey = `validation.${issue?.code}`;
    if (issue?.code && hasKey(issueKey)) return `${main}: ${t(issueKey, varsOf(issue))}`;
    return main;
  }
  if (error instanceof TypeError) return t("feedback.offline");
  return t("feedback.unknown");
};
