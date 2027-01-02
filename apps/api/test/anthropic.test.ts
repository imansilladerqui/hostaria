import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AnthropicModelClient, MODEL } from "../src/kernel/ai/anthropic.js";

/** Stands in for Anthropic's API: keeps what arrives and answers with what each test wrote. */
let reply: { status: number; body: unknown };
let received: Record<string, unknown>;
const server = createServer((request, response) => {
  let data = "";
  request.on("data", (chunk) => {
    data += chunk;
  });
  request.on("end", () => {
    received = JSON.parse(data);
    response.writeHead(reply.status, { "content-type": "application/json" });
    response.end(JSON.stringify(reply.body));
  });
});
let client: AnthropicModelClient;

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const baseURL = `http://127.0.0.1:${port}`;
  client = new AnthropicModelClient("test-key", { baseURL, maxRetries: 0 });
});
afterAll(() => void server.close());

const request = {
  system: { fixed: "Rules", context: "Today" },
  tools: [{ name: "look", description: "Looks", inputSchema: { type: "object" } }],
  messages: [{ role: "user" as const, content: [{ type: "text" as const, text: "Hi" }] }],
};

describe("the Claude client", () => {
  it("leaves out an empty context, which the API refuses", async () => {
    reply = {
      status: 200,
      body: { id: "m0", type: "message", model: MODEL, content: [], usage: {} },
    };
    await client.complete({ ...request, system: { fixed: "Rules", context: "" } });
    expect(received.system).toHaveLength(1);
  });

  it("sends the talk, caches what repeats and reads tools and tokens back", async () => {
    const content = [
      { type: "thinking", thinking: "", signature: "s" },
      { type: "text", text: "Looking." },
      { type: "tool_use", id: "t1", name: "look", input: { from: "2027-01-02" } },
    ];
    reply = {
      status: 200,
      body: {
        id: "m1",
        type: "message",
        role: "assistant",
        model: MODEL,
        content,
        stop_reason: "tool_use",
        usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7 },
      },
    };
    const answer = await client.complete(request);
    expect(answer).toMatchObject({
      model: MODEL,
      stop: "tool_use",
      content: [
        { type: "text", text: "Looking." },
        { type: "tool_use", id: "t1", name: "look" },
      ],
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 7, cacheWriteTokens: 0 },
    });
    expect(received).toMatchObject({
      model: "claude-haiku-5-5",
      cache_control: { type: "ephemeral" },
      system: [{ text: "Rules", cache_control: { type: "ephemeral" } }, { text: "Today" }],
      tools: [{ name: "look", input_schema: { type: "object" } }],
    });

    // The next step gives back the model's turn untouched, reasoning included.
    await client.complete({
      ...request,
      messages: [
        ...request.messages,
        { role: "assistant", content: answer.content, raw: answer.raw },
        {
          role: "user",
          content: [{ type: "tool_result", toolUseId: "t1", content: "{}", isError: false }],
        },
      ],
    });
    expect(received.messages).toMatchObject([
      { role: "user" },
      { role: "assistant", content },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", is_error: false }] },
    ]);
  });

  it("says it cannot answer, without repeating why", async () => {
    reply = {
      status: 401,
      body: { type: "error", error: { type: "authentication_error", message: "bad key" } },
    };
    await expect(client.complete(request)).rejects.toMatchObject({
      status: 503,
      response: { code: "assistantUnavailable" },
    });
  });
});
