import common from "@/locales/common.json";
import errors from "@/locales/errors.json";
import { locale } from "./locale";
import type { Key } from "./messages";

const now = () => (locale() === "es-ES" ? "es" : "en");

/** A text of `common`, for what happens outside a component. */
export const say = (key: Extract<Key, `common.${string}`>) =>
  common[key.slice("common.".length) as keyof typeof common][now()];

const byEnglish = new Map(Object.values(errors).map((text) => [text.en, text]));

/** Messages with a value inside, such as a number or a name: found by their shape. */
const shapes = Object.values(errors)
  .filter((text) => /\{\w+\}/.test(text.en))
  .map((text) => ({
    text,
    names: [...text.en.matchAll(/\{(\w+)\}/g)].map((hole) => hole[1] as string),
    match: new RegExp(
      `^${text.en.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\w+\}/g, "(.+?)")}$`,
    ),
  }));

/** What the server said, in the page's language. A message without a translation stays as sent. */
export const said = (message: string): string => {
  const exact = byEnglish.get(message);
  if (exact) return exact[now()];
  for (const { text, names, match } of shapes) {
    const found = match.exec(message);
    if (!found) continue;
    // What was filled in may be messages too, several of them after a line number.
    const values = new Map(
      names.map((name, at) => [name, (found[at + 1] ?? "").split("; ").map(said).join("; ")]),
    );
    return text[now()].replace(/\{(\w+)\}/g, (hole, name) => values.get(name) ?? hole);
  }
  return message;
};
