/** El modelo paró sin una respuesta usable (se quedó sin espacio, el esquema no cuadró…). */
export class ProviderStop extends Error {
  constructor(reason: string | null) {
    super(`La IA no terminó la respuesta (${reason ?? "sin motivo"}). Prueba otra vez.`);
  }
}

/** Palabras de JSON Schema que no se aceptan en salidas estructuradas. */
const UNSUPPORTED = new Set([
  "$schema",
  "pattern",
  "format",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
]);

/**
 * El esquema en la forma más simple que acepta el modelo: sin restricciones de texto ni de
 * números (las comprueba Zod después) y con los objetos cerrados.
 */
export const plainSchema = (schema: unknown): Record<string, unknown> => {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (!UNSUPPORTED.has(key)) out[key] = key === "properties" ? mapValues(value) : walk(value);
    }
    if (out.type === "object" && out.properties) {
      out.additionalProperties = false;
      out.required = Object.keys(out.properties as object);
    }
    return out;
  };
  const mapValues = (props: unknown) =>
    Object.fromEntries(Object.entries(props as object).map(([key, value]) => [key, walk(value)]));
  return walk(schema) as Record<string, unknown>;
};
