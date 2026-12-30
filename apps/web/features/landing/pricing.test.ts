import { describe, expect, it } from "vitest";
import { monthlyFee } from "./pricing";

describe("la cuota mensual", () => {
  it("es de 3 € por habitación", () => {
    expect(monthlyFee(12)).toBe(36);
    expect(monthlyFee(20)).toBe(60);
  });

  it("nunca baja de 25 €: el mínimo cubre hasta 8 habitaciones", () => {
    expect(monthlyFee(5)).toBe(25);
    expect(monthlyFee(8)).toBe(25);
    expect(monthlyFee(9)).toBe(27);
  });
});
