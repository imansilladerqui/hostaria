import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Messages } from "@/lib/i18n";

/**
 * Los textos para los tests de la web: los mismos que la base recibe en sus migraciones (los
 * INSERT en `translations`). Así los tests comprueban frases reales sin tener los textos
 * copiados en el código, y lo que se edite luego en la consola no los rompe.
 */
// Los tests corren desde apps/web (vitest.config.ts).
const folder = resolve(process.cwd(), "../api/drizzle");
const ROW = /\('((?:[^']|'')*)', '(es|en)', '((?:[^']|'')*)'\)/g;

const load = () => {
  const messages: Record<"es" | "en", Messages> = { es: {}, en: {} };
  for (const file of readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync(resolve(folder, file), "utf8");
    if (!sql.includes('INSERT INTO "translations"')) continue;
    for (const [, key = "", locale, text = ""] of sql.matchAll(ROW))
      messages[locale as "es" | "en"][key.replaceAll("''", "'")] = text.replaceAll("''", "'");
  }
  return messages;
};

export const testMessages = load();
