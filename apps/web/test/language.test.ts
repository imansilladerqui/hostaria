// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { languageOf } from "@/lib/language";
import { messagesFor } from "@/lib/messages";
import { said } from "@/lib/say";

const flat = (value: unknown, path = ""): [string, string][] =>
  typeof value === "string"
    ? [[path, value]]
    : Object.entries(value as object).flatMap(([key, each]) => flat(each, `${path}.${key}`));
const holes = (text: string) => (text.match(/\{\w+\}|<\/?\w+>/g) ?? []).sort().join();

describe("the language", () => {
  it("is the chosen one, else what the browser asks for, else English", () => {
    expect(languageOf(undefined, "es-ES,es;q=0.9")).toBe("es");
    expect(languageOf("en", "es-ES")).toBe("en");
    expect(languageOf(undefined, "fr-FR")).toBe("en");
    expect(languageOf(undefined)).toBe("en");
  });

  it("has every text in both, with the same things to fill in", () => {
    const english = flat(messagesFor("en"));
    const spanish = new Map(flat(messagesFor("es")));
    for (const [key, text] of english) {
      expect(spanish.get(key), key).toBeTruthy();
      expect(holes(spanish.get(key) ?? ""), key).toBe(holes(text));
    }
  });
});

describe("what the server says", () => {
  afterEach(() => {
    document.documentElement.lang = "en";
  });

  it.each([
    ["Wrong password", "Contraseña incorrecta"],
    ["A hotel can have 30 documents.", "Un hotel puede tener 30 documentos."],
    [
      "The AI is turned off for this hotel. Everything still works from the forms and screens.",
      "La IA está desactivada en este hotel. Todo sigue funcionando desde los formularios y las pantallas.",
    ],
    ["Line 3. name: Too small: expected string", "Línea 3. name: demasiado corto o pequeño"],
    ["Something nobody translated", "Something nobody translated"],
  ])("%s", (sent, shown) => {
    document.documentElement.lang = "es";
    expect(said(sent)).toBe(shown);
    document.documentElement.lang = "en";
    expect(said(sent)).toBe(sent);
  });
});
