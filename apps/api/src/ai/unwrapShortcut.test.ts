import { describe, expect, it } from "vitest";
import { unwrapShortcut } from "./aiTools.js";

describe("un atajo pedido como operación", () => {
  it("«set_price» dentro de propose_operation se entiende como el atajo", () => {
    const body = { roomType: "DBL", amountCents: 9500, from: "2027-01-23", to: "2027-01-27" };
    expect(
      unwrapShortcut({ tool: "propose_operation", input: { operation: "set_price", body } }),
    ).toEqual({
      tool: "set_price",
      input: body,
    });
  });

  it("una operación de verdad no se toca", () => {
    const call = {
      tool: "propose_operation",
      input: { operation: "POST /api/reservations", body: {} },
    };
    expect(unwrapShortcut(call)).toBe(call);
  });

  it("un nombre que no es atajo tampoco", () => {
    const call = { tool: "propose_operation", input: { operation: "toString" } };
    expect(unwrapShortcut(call)).toBe(call);
  });
});
