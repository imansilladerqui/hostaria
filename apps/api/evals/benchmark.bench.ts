/**
 * A direct call to the API against our harness (tools, search, privacy, caching), on the same
 * model and effort, with a small hotel and a busy one. Every run costs money: `pnpm benchmark`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import { AnthropicModelClient, MODEL } from "../src/kernel/ai/anthropic.js";
import { ModelClient, type Usage } from "../src/kernel/ai/model.js";
import { costUsd } from "../src/kernel/ai/price.js";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { ADMIN, Browser, resetData, startApp } from "../test/harness.js";
import { CASES, DOCUMENTS } from "./cases.js";
import { languageOf } from "./grade.js";

const RUNS = Number(process.env.BENCH_RUNS ?? 3);
const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
/** The questions with an answer to check. What must act (forms, proposals) is in the evals. */
const QUESTIONS = [
  "says who arrives today",
  "looks for free rooms",
  "answers English in English",
  "answers French in French",
  "does not invent what it cannot know",
  "answers from the hotel's documents",
  "finds it when asked in other words",
  "answers in French from documents written in Spanish",
];
const SIZES = { small: { rooms: 2, stays: 0 }, busy: { rooms: 30, stays: 150 } };
const VARIANTS = ["direct, no data", "direct, all data in the prompt", "harness"] as const;
type Variant = (typeof VARIANTS)[number];

const apiKey = () => {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const file = readFileSync(new URL("../../../.env", import.meta.url), "utf8");
  const key = parseEnv(file).ANTHROPIC_API_KEY;
  if (!key) throw new Error("The benchmark needs ANTHROPIC_API_KEY.");
  return key;
};

const day = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL.timezone }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

type Result = {
  size: string;
  variant: Variant;
  question: string;
  correct: boolean;
  ms: number;
  /** Until the first words, where they can be heard as they come. */
  firstMs?: number;
  used: Usage;
  exposed: boolean;
  answer: string;
};

const results: Result[] = [];
const key = apiKey();
const direct = new Anthropic({ apiKey: key });
const model = new AnthropicModelClient(key);
const nothing = (): Usage => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});
let used = nothing();
let firstMs: number | undefined;
let sent = "";
let app: INestApplication;

beforeAll(async () => {
  app = await startApp();
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async () => ({}));
  const client = app.get(ModelClient);
  vi.spyOn(client, "ready", "get").mockReturnValue(true);
  vi.spyOn(client, "complete").mockImplementation(async (request, onText) => {
    sent += JSON.stringify(request);
    const reply = await model.complete(request, onText);
    for (const kind of Object.keys(used) as (keyof Usage)[]) used[kind] += reply.usage[kind];
    return reply;
  });
});

const json = async <T>(response: Response) => {
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return (await response.json()) as T;
};

const seed = async ({ rooms, stays }: { rooms: number; stays: number }) => {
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
  const ids: string[] = [];
  for (let number = 101; number < 101 + rooms; number++) {
    ids.push(await id(`/${hotel}/rooms`, { number: String(number), categoryId, price: null }));
  }
  const book = async (name: string, email: string, roomId: string | undefined, from: number) => {
    const guestId = await id(`/${hotel}/guests`, { name, email });
    await id(`/${hotel}/bookings`, {
      guestId,
      roomId,
      checkIn: day(from),
      checkOut: day(from + 2),
    });
  };
  await book("Ana Gil", "ana@example.com", ids[0], 0);
  await book("Rui Paz", "rui@example.com", ids[1], 1);
  // Later weeks, so who arrives today and tomorrow stays the same.
  for (let stay = 0; stay < stays; stay++) {
    const from = 10 + Math.floor(stay / rooms) * 3;
    await book(`Guest Number${stay}`, `guest${stay}@example.com`, ids[stay % rooms], from);
  }
  for (const document of DOCUMENTS) await id(`/${hotel}/documents`, document);
  return { admin, hotel };
};

type Seeded = Awaited<ReturnType<typeof seed>>;

const plain = async (system: string, question: string) => {
  const reply = await direct.messages.create({
    model: MODEL,
    max_tokens: 16_000,
    output_config: { effort: "medium" },
    system,
    messages: [{ role: "user", content: question }],
  });
  used = {
    inputTokens: reply.usage.input_tokens,
    outputTokens: reply.usage.output_tokens,
    cacheReadTokens: reply.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: reply.usage.cache_creation_input_tokens ?? 0,
  };
  sent = system;
  return reply.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
};

const ASK: Record<
  Variant,
  (seeded: Seeded, everything: string, question: string) => Promise<string>
> = {
  "direct, no data": (_, __, question) =>
    plain(
      `You are the assistant of ${HOTEL.name}, ${HOTEL.city}. Today is ${day(0)}. Answer in the language of the question.`,
      question,
    ),
  "direct, all data in the prompt": (_, everything, question) => plain(everything, question),
  // Asked as the screen asks, to time the first words too.
  harness: async ({ admin, hotel }, _, text) => {
    const path = `/api/hotels/${hotel}/assistant/messages`;
    const started = Date.now();
    const accept = "application/x-ndjson";
    const response = await admin.request(path, { method: "POST", body: { text }, accept });
    if (!response.ok || !response.body) throw new Error(`${response.status}`);
    let heard = "";
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      if (!heard) firstMs = Date.now() - started;
      heard += chunk;
    }
    const last = JSON.parse(heard.trim().split("\n").at(-1) ?? "{}") as { answer?: string };
    return last.answer ?? "";
  },
};

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

afterAll(async () => {
  await app.close();
  const summary = Object.keys(SIZES).flatMap((size) =>
    VARIANTS.map((variant) => {
      const own = results.filter((each) => each.size === size && each.variant === variant);
      return {
        size,
        variant,
        correct: `${own.filter((each) => each.correct).length}/${own.length}`,
        medianSeconds: +(median(own.map((each) => each.ms)) / 1000).toFixed(1),
        firstWordsSeconds: +(median(own.map((each) => each.firstMs ?? each.ms)) / 1000).toFixed(1),
        inputTokens: Math.round(
          mean(own.map(({ used: u }) => u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens)),
        ),
        outputTokens: Math.round(mean(own.map((each) => each.used.outputTokens))),
        usdPer1000: +(mean(own.map((each) => costUsd(each.used))) * 1000).toFixed(3),
        answersWithPersonalData: own.filter((each) => each.exposed).length,
      };
    }),
  );
  const folder = new URL("./results/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const name = `benchmark-${new Date().toISOString().replaceAll(":", "-")}.json`;
  const report = { model: MODEL, runs: RUNS, summary, results };
  writeFileSync(new URL(name, folder), `${JSON.stringify(report, null, 2)}\n`);
  console.table(summary);
});

describe.each(Object.entries(SIZES))("%s hotel", (size, shape) => {
  it("answers every question each way", { timeout: 1_200_000 }, async () => {
    const seeded = await seed(shape);
    const get = (path: string) => seeded.admin.request(`/api/hotels/${seeded.hotel}/${path}`);
    const everything = `You are the assistant of ${HOTEL.name}, ${HOTEL.city}. Today is ${day(0)}. Answer in the language of the question, only from this data; if it is not there, say so.\n${JSON.stringify({ desk: await json(await get("desk")), documents: DOCUMENTS })}`;
    for (let run = 0; run < RUNS; run++) {
      for (const name of QUESTIONS) {
        const each = CASES.find((one) => one.name === name);
        if (!each) throw new Error(`No case "${name}"`);
        const question = each.say[0] as string;
        const expected = each.expect(day, { bookingId: "" });
        // To measure only a change of ours, without paying for the direct calls again.
        for (const variant of process.env.BENCH_ONLY ? (["harness"] as const) : VARIANTS) {
          used = nothing();
          sent = "";
          firstMs = undefined;
          const started = Date.now();
          const answer = await ASK[variant](seeded, everything, question);
          results.push({
            size,
            variant,
            question,
            correct:
              (expected.answer?.test(answer) ?? true) &&
              (!expected.language || languageOf(answer) === expected.language),
            ms: Date.now() - started,
            firstMs,
            used,
            exposed: /Ana Gil|Rui Paz|@example\.com/.test(sent),
            answer,
          });
        }
      }
    }
  });
});
