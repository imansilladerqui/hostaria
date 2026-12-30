import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Columnas de grid que no saltan. Un `1fr` suelto vale «lo que sobre, pero nunca menos que lo
 * más ancho de dentro»: si el contenido cambia (un formulario que pasa a ser una tarjeta, un
 * texto largo, una tabla en móvil) las columnas se recolocan o desbordan la pantalla.
 * `minmax(0, 1fr)` es un reparto fijo, pase lo que pase dentro. Este test lo exige en todo el
 * código de la web: en los .css (grid-template-columns) y en las clases de Tailwind
 * (grid-cols-[…]; las grid-cols-N de Tailwind ya usan minmax(0, 1fr)).
 */
const ROOT = process.cwd();
const SKIP = new Set(["node_modules", ".next", ".turbo", "coverage"]);

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(css|tsx?)$/.test(name) && !name.includes(".test.") ? [path] : [];
  });

/** Los `fr` que quedan fuera de un minmax(…). */
const looseFr = (columns: string) =>
  columns.replace(/minmax\([^)]*\)/g, "").match(/(^|[^\w.])\d*\.?\d+fr\b/g) ?? [];

describe("columnas de grid", () => {
  it("ninguna crece con su contenido: cada fr va dentro de minmax(0, …)", () => {
    const problems: string[] = [];
    for (const path of files(ROOT)) {
      const text = readFileSync(path, "utf8");
      const values = path.endsWith(".css")
        ? [...text.matchAll(/grid-template-columns:\s*([^;]+)/g)].map((m) => m[1])
        : [...text.matchAll(/grid-cols-\[([^\]]+)\]/g)].map((m) => m[1].replaceAll("_", " "));
      for (const value of values) {
        if (looseFr(value).length > 0) problems.push(`${relative(ROOT, path)}: ${value.trim()}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
