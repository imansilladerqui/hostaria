import { describe, expect, it } from "vitest";
import { isGrave, type ResolvedCall } from "./aiTools.js";

const operation = (id: string, secrets: string[] = []) =>
  ({
    tool: "propose_operation",
    operation: id,
    params: {},
    query: {},
    body: {},
    summary: "",
    secrets,
  }) as ResolvedCall;
const shortcut = (tool: string) =>
  ({ tool, summary: "", ids: {}, input: {} }) as unknown as ResolvedCall;

describe("qué pide un «¿seguro?» además del clic", () => {
  it("lo corriente va con un clic", () => {
    expect(isGrave(shortcut("move_reservation"))).toBe(false);
    expect(isGrave(shortcut("assign_room"))).toBe(false);
    expect(isGrave(shortcut("set_price"))).toBe(false);
    expect(isGrave(operation("PATCH /api/reservations/{id}"))).toBe(false);
    expect(isGrave(operation("POST /api/rooms"))).toBe(false);
  });

  it("cancelar, borrar, dinero, equipo y claves piden confirmar dos veces", () => {
    expect(isGrave(shortcut("cancel_reservation"))).toBe(true);
    expect(isGrave(operation("POST /api/reservations/{id}/cancel"))).toBe(true);
    expect(isGrave(operation("DELETE /api/rooms/{id}"))).toBe(true);
    expect(isGrave(operation("POST /api/invoices"))).toBe(true);
    expect(isGrave(operation("POST /api/team/invitations"))).toBe(true);
  });
});
