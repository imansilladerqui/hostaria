import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(import.meta.dirname, "../src");
const WEB_MODULES = resolve(import.meta.dirname, "../../web/modules");

/** Each module and the modules it may use. New ones are declared here; no cycles. */
const MODULES: Record<string, string[]> = {
  activity: [],
  platform: ["activity"],
  hotels: ["platform", "activity"],
  checkin: ["hotels", "activity"],
  assistant: ["platform", "hotels", "activity"],
  imports: ["hotels"],
};

const filesIn = (root: string) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|tsx|sql)$/.test(file))
    .map((file) => join(root, file));

/** The module a path under `root` belongs to, and the rest of the path. */
const split = (root: string, path: string) => {
  const parts = relative(root, path).split("/");
  if (root === SRC) return parts[0] === "modules" ? [parts[1], parts.slice(2).join("/")] : [];
  return relative(root, path).startsWith("..") ? [] : [parts[0], parts.slice(1).join("/")];
};

const imports = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+|@\/[^"]+)"/g)].map(
    (match) => {
      const target = match[1] ?? "";
      return target.startsWith("@/")
        ? resolve(WEB_MODULES, "..", target.slice(2))
        : resolve(file, "..", target);
    },
  );

const mayUse = (owner: string, other: string) => MODULES[owner]?.includes(other) ?? false;

describe("module boundaries", () => {
  it("every module folder is declared, with no cycles", () => {
    expect(readdirSync(join(SRC, "modules")).sort()).toEqual(Object.keys(MODULES).sort());
    const reaches = (from: string, to: string): boolean =>
      (MODULES[from] ?? []).some((next) => next === to || reaches(next, to));
    for (const name of Object.keys(MODULES)) expect(reaches(name, name)).toBe(false);
  });

  it("the image carries the migrations of every module that has them", () => {
    const image = readFileSync(resolve(SRC, "../../../Dockerfile"), "utf8");
    const without = Object.keys(MODULES).filter(
      (name) =>
        existsSync(join(SRC, "modules", name, "migrations")) &&
        !image.includes(`src/modules/${name}/migrations`),
    );
    expect(without).toEqual([]);
  });

  it("modules are used only if declared, and only through their interface", () => {
    const broken = filesIn(SRC).flatMap((file) => {
      const [owner] = split(SRC, file);
      return imports(file).flatMap((target) => {
        const [other, entry] = split(SRC, target);
        if (!other || other === owner) return [];
        // The composition root (app.module, app.setup) may use any module; the kernel none.
        const inKernel = relative(SRC, file).startsWith("kernel/");
        const allowed = !inKernel && (!owner || mayUse(owner, other));
        return allowed && entry === "index.js"
          ? []
          : [`${relative(SRC, file)} → ${relative(SRC, target)}`];
      });
    });
    expect(broken).toEqual([]);
  });

  it("no module touches another module's tables, not even in raw SQL", () => {
    const broken = filesIn(join(SRC, "modules")).flatMap((file) => {
      const [owner] = split(SRC, file);
      const source = readFileSync(file, "utf8");
      return Object.keys(MODULES)
        .filter((other) => other !== owner)
        .filter((other) =>
          new RegExp(`\\b(from|join|into|update|references|table)\\s+"?${other}"?\\.`, "i").test(
            source,
          ),
        )
        .map((other) => `${relative(SRC, file)} → ${other}`);
    });
    expect(broken).toEqual([]);
  });

  it("hotel data is reached only through its scope, where the database keeps hotels apart", () => {
    const broken = filesIn(join(SRC, "modules/hotels")).filter(
      (file) => !file.endsWith("/scope.ts") && /\bDB\b/.test(readFileSync(file, "utf8")),
    );
    expect(broken).toEqual([]);
  });

  it("a module's screens only use the screens of modules it may use", () => {
    const broken = filesIn(WEB_MODULES).flatMap((file) => {
      const [owner = ""] = split(WEB_MODULES, file);
      return imports(file).flatMap((target) => {
        const [other] = split(WEB_MODULES, target);
        const inside = !relative(WEB_MODULES, target).startsWith("..");
        return inside && other && other !== owner && !mayUse(owner, other)
          ? [`${relative(WEB_MODULES, file)} → ${other}`]
          : [];
      });
    });
    expect(broken).toEqual([]);
  });
});
