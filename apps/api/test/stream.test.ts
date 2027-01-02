import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelClient, type ModelReply, type ModelRequest } from "../src/kernel/ai/model.js";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { ADMIN, Browser, resetData, startApp } from "./harness.js";

let app: INestApplication;
const usage = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
const says = (text: string, stop: ModelReply["stop"] = "end"): ModelReply => ({
  model: "fake",
  content: [{ type: "text", text }],
  stop,
  usage,
});
type Turn = (request: ModelRequest, onText?: (delta: string) => void) => Promise<ModelReply>;
let turns: Turn[] = [];

/** Says the text in the given pieces, as the provider does. */
const inPieces =
  (pieces: string[], stop?: ModelReply["stop"]): Turn =>
  async (_, onText) => {
    for (const piece of pieces) onText?.(piece);
    return says(pieces.join(""), stop);
  };

beforeAll(async () => {
  app = await startApp();
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async () => ({}));
  const model = app.get(ModelClient);
  vi.spyOn(model, "ready", "get").mockReturnValue(true);
  vi.spyOn(model, "complete").mockImplementation((request, onText) => {
    const turn = turns.shift();
    if (!turn) throw new Error("no more turns");
    return turn(request, onText);
  });
});
afterAll(() => app.close());
beforeEach(() => resetData(app));

const setUp = async () => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const made = await admin.request("/api/hotels", {
    method: "POST",
    body: { name: "Hotel Sol", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" },
  });
  const { id } = (await made.json()) as { id: string };
  const ask = (text: string) =>
    admin.request(`/api/hotels/${id}/assistant/messages`, {
      method: "POST",
      body: { text },
      accept: "application/x-ndjson",
    });
  const heard = async (text: string) =>
    (await (await ask(text)).text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, string>);
  return { ask, heard };
};

describe("an answer heard as it is written", () => {
  it("arrives in whole words, with hidden data put back, and then complete", async () => {
    const { heard } = await setUp();
    turns = [inPieces(["Write to [em", "ail_1] today", " please."])];
    const events = await heard("My email is jane@example.com");
    expect(events.map(({ type, text }) => [type, text])).toEqual([
      ["text", "Write to "],
      ["text", "jane@example.com "],
      ["text", "today "],
      ["done", undefined],
    ]);
    expect(events.at(-1)).toMatchObject({ answer: "Write to jane@example.com today please." });
  });

  it("drops what was said before looking something up", async () => {
    const { heard } = await setUp();
    const lookUp: Turn = async (_, onText) => {
      onText?.("Let me look. ");
      const call = { type: "tool_use" as const, id: "t1", name: "find_bookings", input: {} };
      return { ...says("", "tool_use"), content: [call] };
    };
    turns = [lookUp, inPieces(["Nobody. "])];
    const types = (await heard("Who is here?")).map(({ type }) => type);
    expect(types).toEqual(["text", "reset", "text", "done"]);
  });

  it("says why when it fails halfway, and keeps its status when it fails before", async () => {
    const { ask, heard } = await setUp();
    turns = [
      async (_, onText) => {
        onText?.("Today ");
        throw new Error("down");
      },
      async () => {
        throw new Error("down");
      },
    ];
    expect((await heard("Who is here?")).at(-1)).toEqual({
      type: "error",
      message: "Something went wrong. Try again.",
    });
    expect((await ask("Who is here?")).status).toBe(500);
  });
});
