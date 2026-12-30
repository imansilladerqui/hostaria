import { describe, expect, it } from "vitest";
import { aiToolDefinitions, parseToolCall } from "./ai.js";

describe("herramientas de la IA", () => {
  it("acepta una llamada conocida y normaliza los códigos", () => {
    expect(
      parseToolCall({ tool: "assign_room", input: { reservation: "r-0387", room: "105" } }),
    ).toEqual({ tool: "assign_room", input: { reservation: "R-0387", room: "105" } });
  });

  it("descarta herramientas que no existen y entradas mal formadas", () => {
    expect(parseToolCall({ tool: "drop_table", input: {} })).toBeNull();
    expect(
      parseToolCall({ tool: "cancel_reservation", input: { reservation: "0387" } }),
    ).toBeNull();
    expect(
      parseToolCall({
        tool: "set_price",
        input: { roomType: "DBS", from: "2026-12-24", to: "2026-12-26", amountCents: -5 },
      }),
    ).toBeNull();
  });

  it("da a cada herramienta un JSON Schema para el modelo", () => {
    const definitions = aiToolDefinitions();
    expect(definitions.map((tool) => tool.name)).toEqual([
      "assign_room",
      "move_reservation",
      "cancel_reservation",
      "set_price",
      // Las de la API: con ellas la IA puede todo lo que puede la persona.
      "list_operations",
      "describe_operation",
      "read",
      "propose_operation",
    ]);
    expect(definitions[0]?.inputSchema).toMatchObject({
      type: "object",
      required: ["reservation", "room"],
    });
  });
});
