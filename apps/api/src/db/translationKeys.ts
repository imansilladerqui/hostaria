import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadEnv } from "../config/env.js";
import { createPool } from "./client.js";

/**
 * Escribe `packages/shared/src/translationKeys.ts` con las claves que hay en la tabla
 * `translations`, ya migrada. Así una migración de textos basta: nadie copia claves a mano y
 * TypeScript avisa en la web si se usa una que no existe. Corre al final de `pnpm db:migrate`
 * (en local; en producción el archivo ya viene hecho del repositorio).
 */
const KEYS_FILE = fileURLToPath(
  new URL("../../../../packages/shared/src/translationKeys.ts", import.meta.url),
);

const renderKeysFile = (keys: readonly string[]) => `/**
 * Todas las claves de texto de hostar.ia (panel y landing). ARCHIVO GENERADO por
 * \`pnpm db:migrate\` a partir de la tabla \`translations\`: no se edita a mano. Una pantalla
 * nueva que necesita un texto solo añade una migración con su texto en cada idioma; al migrar,
 * su clave aparece aquí. Un test comprueba que base y archivo coinciden.
 *
 * Plurales: \`clave_one\` y \`clave_other\`; el código pide \`clave\` con \`count\`.
 */
export const TRANSLATION_LOCALES = ["es", "en"] as const;
export type TranslationLocale = (typeof TRANSLATION_LOCALES)[number];

export const TRANSLATION_KEYS = [
${keys.map((key) => `  ${JSON.stringify(key)},`).join("\n")}
] as const;

export type RawTranslationKey = (typeof TRANSLATION_KEYS)[number];
`;

/** Devuelve si el archivo cambió. */
export const writeKeysFile = async (connectionString: string) => {
  const pool = createPool(connectionString);
  try {
    const { rows } = await pool.query<{ key: string }>(
      `select key from translations group by key order by key collate "C"`,
    );
    const next = renderKeysFile(rows.map((row) => row.key));
    if (readFileSync(KEYS_FILE, "utf8") === next) return false;
    writeFileSync(KEYS_FILE, next);
    return true;
  } finally {
    await pool.end();
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const changed = await writeKeysFile(loadEnv().DATABASE_URL);
  console.log(changed ? "Claves de texto actualizadas." : "Claves de texto al día.");
}
