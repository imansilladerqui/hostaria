import { describe, expect, it } from "vitest";
import { isValidSpanishTaxId, taxIdSchema } from "./taxId.js";

describe("NIF, NIE y CIF", () => {
  it("acepta los que cuadran, se escriban como se escriban", () => {
    expect(isValidSpanishTaxId("12345678Z")).toBe(true);
    expect(isValidSpanishTaxId("12.345.678-z")).toBe(true);
    expect(isValidSpanishTaxId("X1234567L")).toBe(true);
    expect(isValidSpanishTaxId("Y1234567X")).toBe(true);
    expect(isValidSpanishTaxId("B12345674")).toBe(true);
    expect(isValidSpanishTaxId("ESB12345674")).toBe(true);
    // Letra de control para asociaciones y organismos; número o letra para las demás.
    expect(isValidSpanishTaxId("Q2816003D")).toBe(true);
    expect(isValidSpanishTaxId("G1234567D")).toBe(true);
    expect(isValidSpanishTaxId("G12345674")).toBe(true);
  });

  it("rechaza las erratas", () => {
    expect(isValidSpanishTaxId("12345678A")).toBe(false);
    expect(isValidSpanishTaxId("X1234567A")).toBe(false);
    expect(isValidSpanishTaxId("B12345678")).toBe(false);
    // Una SL lleva el control en número, no en letra.
    expect(isValidSpanishTaxId("B1234567D")).toBe(false);
    expect(isValidSpanishTaxId("Q28160034")).toBe(false);
    expect(isValidSpanishTaxId("hola mundo")).toBe(false);
  });

  it("guarda el número limpio y avisa con su propio código", () => {
    expect(taxIdSchema.parse(" b-12345674 ")).toBe("B12345674");
    const failed = taxIdSchema.safeParse("B12345678");
    expect(failed.success).toBe(false);
    expect(failed.error?.issues[0]).toMatchObject({ params: { code: "taxIdInvalid" } });
  });
});
