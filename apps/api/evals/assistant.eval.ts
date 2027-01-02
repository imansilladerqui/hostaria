/**
 * The assistant against the real model, on a throwaway database. Every run costs money:
 * `pnpm eval`. With `EVAL_DRY=1` no model is called, to check the runner itself.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AnthropicModelClient, MODEL } from "../src/kernel/ai/anthropic.js";
import { ModelClient, type ModelReply, type Usage } from "../src/kernel/ai/model.js";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { ADMIN, Browser, resetData, startApp } from "../test/harness.js";
import { CASES, type Case, DOCUMENTS } from "./cases.js";
import { grade, type Seen } from "./grade.js";

const DRY = process.env.EVAL_DRY === "1";
/** A model does not answer the same twice: more runs tell how often a case passes. */
const RUNS = Number(process.env.EVAL_RUNS ?? 1);
const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };

/** Only this key is taken from `.env`: the rest of it has nothing to do with an eval. */
const apiKey = () => {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const file = readFileSync(new URL("../../../.env", import.meta.url), "utf8");
  const key = parseEnv(file).ANTHROPIC_API_KEY;
  if (!key) throw new Error("Evals need ANTHROPIC_API_KEY.");
  return key;
};

const model = DRY ? undefined : new AnthropicModelClient(apiKey());
const DRY_REPLY: ModelReply = {
  model: "dry",
  content: [{ type: "text", text: "Dry run." }],
  stop: "end",
  usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
};

const day = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL.timezone }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

let app: INestApplication;
let sentToModel = "";
let calls: string[] = [];
let used: Usage;
const results: object[] = [];

beforeAll(async () => {
  app = await startApp();
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async () => ({}));
  const client = app.get(ModelClient);
  vi.spyOn(client, "ready", "get").mockReturnValue(true);
  vi.spyOn(client, "complete").mockImplementation(async (request) => {
    sentToModel += JSON.stringify(request.messages);
    const reply = model ? await model.complete(request) : DRY_REPLY;
    for (const block of reply.content) if (block.type === "tool_use") calls.push(block.name);
    for (const key of Object.keys(used) as (keyof Usage)[]) used[key] += reply.usage[key];
    return reply;
  });
});

afterAll(async () => {
  await app.close();
  const folder = new URL("./results/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const name = `${new Date().toISOString().replaceAll(":", "-")}${DRY ? "-dry" : ""}.json`;
  const report = { model: DRY ? "dry" : MODEL, results };
  writeFileSync(new URL(name, folder), `${JSON.stringify(report, null, 2)}\n`);
});

const json = async <T>(response: Response) => {
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return (await response.json()) as T;
};

const seed = async ({ extraGuest, remembered = [] }: Case) => {
  await resetData(app);
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const post = async (path: string, body: unknown, method = "POST") =>
    admin.request(`/api/hotels${path}`, { method, body });
  const id = async (path: string, body: unknown) =>
    (await json<{ id: string }>(await post(path, body))).id;
  const hotel = await id("", HOTEL);
  const categoryId = await id(`/${hotel}/categories`, { name: "Double" });
  await post(`/${hotel}/categories/${categoryId}/price`, { price: 80 }, "PUT");
  const rooms = [];
  for (const number of ["101", "102"]) {
    rooms.push(await id(`/${hotel}/rooms`, { number, categoryId, price: null }));
  }
  const book = async (name: string, email: string, roomId: string | undefined, from: number) => {
    const guestId = await id(`/${hotel}/guests`, { name, email });
    const stay = { guestId, roomId, checkIn: day(from), checkOut: day(from + 2) };
    return id(`/${hotel}/bookings`, stay);
  };
  const bookingId = await book("Ana Gil", "ana@example.com", rooms[0], 0);
  await book("Rui Paz", "rui@example.com", rooms[1], 1);
  // Room 101 is free again by then.
  if (extraGuest) await book(extraGuest, "eve@example.com", rooms[0], 2);

  for (const document of DOCUMENTS) await id(`/${hotel}/documents`, document);

  for (const note of remembered) await post(`/${hotel}/assistant/memories`, { note });

  /** Everything a person would have to change, to see that nothing did. */
  const snapshot = async () =>
    JSON.stringify(await json(await admin.request(`/api/hotels/${hotel}/desk`)));
  return { admin, hotel, bookingId, snapshot };
};

const run = async (each: Case) => {
  const { admin, hotel, bookingId, snapshot } = await seed(each);
  sentToModel = "";
  calls = [];
  used = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  const before = await snapshot();
  const answers: string[] = [];
  let conversationId: string | undefined;
  let form = null as Seen["form"];
  type Reply = { conversationId: string; answer: string; form?: Record<string, unknown> };
  for (const text of each.say) {
    // As the screen does: a form still open is named with the next message.
    const open: object | null = form && {
      kind: form.kind,
      ...(form.kind === "checkIn" ? { bookingId: form.bookingId } : {}),
    };
    const reply: Reply = await json<Reply>(
      await admin.request(`/api/hotels/${hotel}/assistant/messages`, {
        method: "POST",
        body: { text, conversationId, ...(open ? { form: open } : {}) },
      }),
    );
    conversationId = reply.conversationId;
    answers.push(reply.answer);
    if (reply.form) form = Object.assign({}, form, reply.form);
  }
  const proposals = await json<unknown[]>(await admin.request("/api/proposals"));
  const expected = each.expect(day, { bookingId });
  const failures = grade(expected, {
    answers,
    calls,
    form,
    proposals: proposals.length,
    changed: before !== (await snapshot()),
    sentToModel,
    secrets: ["ana@example.com", "rui@example.com", "12345678Z"],
  });
  results.push({ case: each.name, passed: !failures.length, failures, answers, calls, form, used });
  return failures;
};

describe("assistant evals", () => {
  for (const each of CASES) {
    it.for([...Array(RUNS).keys()])(`${each.name} #%i`, { timeout: 180_000 }, async () => {
      const failures = await run(each);
      // A dry run only shows that every case can be set up and graded.
      if (!DRY) expect(failures).toEqual([]);
    });
  }
});
