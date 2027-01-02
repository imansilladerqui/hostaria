import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../..");
const SCREENS = ["packages/design-system/src", "apps/web/app", "apps/web/modules", "apps/web/lib"];

/** Space or type written as a number instead of a token. Zero is not a choice. */
const LOOSE =
  /(?<![\w-])(?:(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-[1-9.][\d.]*|text-(?:\[\d+px\]|xs|sm|lg|xl|2xl|3xl))(?![\w./-])/g;

const files = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith("opengraph-image.tsx"))
    .map((file) => join(folder, file));

describe("spacing and type tokens", () => {
  it("are what every screen uses", () => {
    const loose = SCREENS.flatMap(files).flatMap((file) =>
      (readFileSync(join(ROOT, file), "utf8").match(LOOSE) ?? []).map((each) => `${file}: ${each}`),
    );
    expect(loose).toEqual([]);
  });

  it("are not named like a CSS size, which they would silently replace", () => {
    const theme = readFileSync(join(ROOT, "packages/design-system/theme.css"), "utf8");
    const names = [...theme.matchAll(/--spacing-([\w-]+):/g)].map(([, name]) => name);
    const taken = ["screen", "full", "auto", "min", "max", "fit", "px", "dvh", "svh", "lvh"];
    expect(names.filter((name) => taken.includes(name as string))).toEqual([]);
  });
});
