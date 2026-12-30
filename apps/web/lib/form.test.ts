import { createRoomTypeSchema } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import { testMessages } from "@/test/messages";
import { centsToEuros, eurosToCents, parseForm } from "./form";
import { createTranslator } from "./i18n";

const t = createTranslator("es", testMessages.es);

describe("eurosToCents", () => {
  it.each([
    ["95", 9500],
    ["95,5", 9550],
    ["95.50", 9550],
    [" 120 € ", 12000],
  ])("«%s» son %i céntimos", (input, cents) => {
    expect(eurosToCents(input)).toBe(cents);
  });

  it.each(["", "abc", "9,999", "-5"])("«%s» no es un precio", (input) => {
    expect(eurosToCents(input)).toBeNull();
  });

  it("vuelve a euros con el separador de cada idioma", () => {
    expect(centsToEuros(9550)).toBe("95,50");
    expect(centsToEuros(9550, "en-GB")).toBe("95.50");
    expect(centsToEuros(1_000_000)).toBe("10000,00");
  });
});

describe("parseForm", () => {
  const valid = { code: "dbl", name: "Doble", baseOccupancy: 2, maxOccupancy: 2 };

  it("devuelve los datos ya normalizados por el esquema compartido", () => {
    const parsed = parseForm(createRoomTypeSchema, valid, {}, t);
    expect(parsed).toMatchObject({ ok: true, data: { code: "DBL", active: true } });
  });

  it("traduce cada campo con nuestro mensaje", () => {
    const parsed = parseForm(
      createRoomTypeSchema,
      { ...valid, code: "D B" },
      { code: "Código no válido" },
      t,
    );
    expect(parsed).toEqual({ ok: false, errors: { code: "Código no válido" } });
  });

  it("respeta el mensaje en castellano de un refine del esquema", () => {
    const parsed = parseForm(
      createRoomTypeSchema,
      { ...valid, maxOccupancy: 1 },
      { maxOccupancy: "otro" },
      t,
    );
    expect(parsed).toEqual({
      ok: false,
      errors: { maxOccupancy: "La ocupación máxima no puede ser menor que la base" },
    });
  });
});
