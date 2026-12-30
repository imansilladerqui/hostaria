import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { aiToolDefinitions } from "@hostaria/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anthropicProvider } from "../src/ai/providers/anthropicProvider.js";
import { ModelClient } from "../src/ai/providers/modelClient.js";
import { plainSchema } from "../src/ai/providers/providerShared.js";

/**
 * El adaptador contra un servidor local que responde como Anthropic: ninguna clave real, ninguna
 * llamada fuera. El modelo consulta (`read`), propone un cambio y contesta.
 */

let server: Server;
let baseUrl = "";
let replies: unknown[] = [];
let received: { path: string; body: Record<string, unknown> }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      received.push({ path: req.url ?? "", body: raw ? JSON.parse(raw) : {} });
      const reply = replies.shift();
      res.writeHead(reply ? 200 : 500, { "content-type": "application/json" });
      res.end(JSON.stringify(reply ?? { error: "sin respuesta preparada" }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  replies = [];
  received = [];
});

const READ = { operation: "GET /api/auth/me" };
const PROPOSAL = {
  operation: "POST /api/reservations/{id}/invoices",
  params: { id: "R-0412" },
  body: { kind: "simplified" },
};
const anthropicMessage = (content: unknown[], stopReason: string) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-haiku-5-5",
  content,
  stop_reason: stopReason,
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 10 },
});

const MODEL = "claude-haiku-5-5";
const provider = () => anthropicProvider("sk-ant-prueba", MODEL, { baseURL: baseUrl });
/** El modelo pide una consulta y una propuesta a la vez. */
const TOOL_TURN = anthropicMessage(
  [
    { type: "thinking", thinking: "", signature: "firma-razonamiento" },
    { type: "tool_use", id: "t1", name: "read", input: READ },
    { type: "tool_use", id: "t2", name: "propose_operation", input: PROPOSAL },
  ],
  "tool_use",
);
const finalTurn = (text: string) => anthropicMessage([{ type: "text", text }], "end_turn");

const CONTEXT = {
  today: "2026-12-23" as const,
  hotelName: "Hotel Colibrí",
  roomTypes: [{ code: "DBL", name: "Doble" }],
  ratePlans: [{ code: "BAR", name: "Tarifa flexible" }],
  facts: {
    roomsTotal: 20,
    occupiedTonight: 12,
    arrivalsToday: 3,
    departuresToday: 2,
    unassignedSoon: 1,
  },
};

describe("adaptador de Anthropic", () => {
  it("consulta, propone sin ejecutar y contesta", async () => {
    replies = [TOOL_TURN, finalTurn("Te propongo emitir la factura de la R-0412.")];
    const consulted: { tool: string; input: unknown }[] = [];
    const client = new ModelClient(provider());
    const result = await client.chat({
      text: "emite la factura de la R-0412",
      history: [{ role: "assistant", text: "Hola" }],
      context: CONTEXT,
      tools: aiToolDefinitions(),
      runTool: async (tool, input) => {
        consulted.push({ tool, input });
        return { role: "reception" };
      },
    });
    // La consulta se hizo; la propuesta, no: vuelve como llamada pendiente de confirmar.
    expect(consulted).toEqual([{ tool: "read", input: READ }]);
    expect(result.calls).toEqual([{ tool: "propose_operation", input: PROPOSAL }]);
    expect(result.reply).toBe("Te propongo emitir la factura de la R-0412.");
    expect(received).toHaveLength(2);
    // Al modelo le vuelve el resultado de la consulta y el aviso de que la propuesta no está hecha.
    const second = JSON.stringify(((received[1]?.body.messages ?? []) as unknown[]).at(-1));
    expect(second).toContain("reception");
    expect(JSON.stringify(received[1]?.body)).toContain("Propuesta registrada");
    // Las instrucciones llevan el hotel y la fecha.
    expect(JSON.stringify(received[0]?.body)).toContain("Hotel Colibrí");
    expect(JSON.stringify(received[0]?.body)).toContain("2026-12-23");
  });

  it("redacta con salida en JSON", async () => {
    const draft = { subject: "Bienvenida", body: "Hola, Emma" };
    replies = [finalTurn(JSON.stringify(draft))];
    const result = await new ModelClient(provider()).draftMessage({
      purpose: "welcome",
      language: "es",
      facts: {
        hotelName: "Hotel Colibrí",
        hotelAddress: "Calle Mayor 1",
        guestName: "Emma",
        code: "R-0412",
        checkIn: "24/12/2026",
        checkOut: "26/12/2026",
        nights: 2,
        roomTypeName: "Doble",
        total: "200,00 €",
      },
    });
    expect(result).toEqual(draft);
    expect(received[0]?.body.output_config).toMatchObject({ format: { type: "json_schema" } });
  });
});

it("reenvía el razonamiento tal cual, siempre con Haiku", async () => {
  replies = [TOOL_TURN, finalTurn("Listo")];
  await new ModelClient(provider()).chat({
    text: "factura R-0412",
    history: [],
    context: CONTEXT,
    tools: aiToolDefinitions(),
    runTool: async () => ({}),
  });
  const second = received[1]?.body ?? {};
  expect(JSON.stringify(second)).toContain("firma-razonamiento");
  expect(second.model).toBe(MODEL);
  expect(second.output_config).toEqual({ effort: "medium" });
});

it("un rechazo del modelo se contesta, no se ejecuta", async () => {
  replies = [{ ...finalTurn(""), stop_reason: "refusal" }];
  const result = await new ModelClient(provider()).chat({
    text: "algo",
    history: [],
    context: CONTEXT,
    tools: aiToolDefinitions(),
    runTool: async () => ({}),
  });
  expect(result.calls).toEqual([]);
  expect(result.reply).toBe("No puedo ayudarte con eso.");
});

it("el esquema de salida queda cerrado y sin palabras que no aceptan todos", () => {
  const schema = plainSchema({
    $schema: "x",
    type: "object",
    properties: { date: { type: "string", pattern: "^\\d{4}$" }, n: { type: ["string", "null"] } },
  });
  expect(schema).toEqual({
    type: "object",
    properties: { date: { type: "string" }, n: { type: ["string", "null"] } },
    additionalProperties: false,
    required: ["date", "n"],
  });
});

describe("columnas de una importación", () => {
  it("pide un formato que el modelo admite (sin uniones) y traduce «» a null", async () => {
    replies = [
      anthropicMessage(
        [
          {
            type: "text",
            text: JSON.stringify({
              sheet: "reservas",
              mapping: { guestName: "Cliente", guestEmail: "" },
              guests: { sheet: "", mapping: {} },
              rooms: { sheet: "habitaciones", mapping: { number: "Número", roomType: "" } },
            }),
          },
        ],
        "end_turn",
      ),
    ];
    const client = new ModelClient(anthropicProvider("sk-test", "modelo", { baseURL: baseUrl }));

    const answer = await client.mapColumns({
      sheets: ["reservas", "habitaciones"].map((name) => ({
        name,
        headers: ["Cliente", "Número"],
        sample: [],
        preamble: [],
        rows: 1,
      })),
    });

    // La API rechaza más de 16 campos con unión («algo o null»): aquí no puede haber ninguno.
    const sent = JSON.stringify(received[0]?.body.output_config);
    expect(sent).not.toContain("anyOf");
    expect(sent).not.toMatch(/"type":\[/);
    expect(answer.sheet).toBe("reservas");
    expect(answer.mapping).toMatchObject({ guestName: "Cliente", guestEmail: null });
    expect(answer.guests).toBeNull();
    expect(answer.rooms).toEqual({
      sheet: "habitaciones",
      mapping: expect.objectContaining({ number: "Número", roomType: null }),
    });
  });
});
