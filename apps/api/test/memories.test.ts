import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelClient, type ModelReply, type ModelRequest } from "../src/kernel/ai/model.js";
import { DB } from "../src/kernel/db/tokens.js";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { PeopleService } from "../src/modules/platform/index.js";
import { ADMIN, Browser, resetData, startApp } from "./harness.js";

const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const USED = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };

let app: INestApplication;
let sent: string[];
let asked: ModelRequest[];
let replies: Partial<ModelReply>[];

beforeAll(async () => {
  app = await startApp();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await resetData(app);
  sent = [];
  asked = [];
  replies = [];
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
    sent.push(mail.text);
    return {};
  });
  const model = app.get(ModelClient);
  vi.spyOn(model, "ready", "get").mockReturnValue(true);
  vi.spyOn(model, "complete").mockImplementation(async (request) => {
    asked.push(structuredClone(request));
    return { model: "test-model", content: [], stop: "end", usage: USED, ...replies.shift() };
  });
});
afterAll(() => app.close());

const setUp = async () => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const made = await admin.request("/api/hotels", { method: "POST", body: HOTEL });
  const { id: hotel } = (await made.json()) as { id: string };
  await admin.request(`/api/hotels/${hotel}/guests`, {
    method: "POST",
    body: { name: "Ana Gil" },
  });
  const staff = { email: "rui@example.com", name: "Rui Paz", role: "reception" };
  await admin.request(`/api/hotels/${hotel}/staff`, { method: "POST", body: staff });
  const token = /invitation#([\w-]+)/.exec(sent.at(-1) ?? "")?.[1];
  const password = "green-river-kettle-moon-17";
  await new Browser().request("/api/invitations/accept", {
    method: "POST",
    body: { token, password },
  });
  const clerk = new Browser();
  await clerk.login(password, staff.email);

  const path = `/api/hotels/${hotel}/assistant`;
  const remember = (who: Browser, note: string) =>
    who.request(`${path}/memories`, { method: "POST", body: { note } });
  const ask = async (who: Browser) => {
    const body = { text: "Hello" };
    await who.request(`${path}/messages`, { method: "POST", body });
    return asked.at(-1)?.system.context ?? "";
  };
  const notes = async (who: Browser) =>
    ((await (await who.request(path)).json()) as { memories: { id: string; note: string }[] })
      .memories;
  return { admin, clerk, path, remember, ask, notes };
};

describe("memory", () => {
  it("goes with that person's questions, and nobody else's", async () => {
    const { admin, clerk, remember, ask, notes } = await setUp();
    expect((await remember(clerk, "Answer in one sentence")).status).toBe(201);
    expect(await ask(clerk)).toContain("- Answer in one sentence");
    expect(await ask(admin)).not.toContain("one sentence");
    expect(await notes(admin)).toEqual([]);
  });

  it("is removed only by its owner, and then forgotten", async () => {
    const { admin, clerk, path, remember, ask, notes } = await setUp();
    await remember(clerk, "Answer in one sentence");
    const [note] = await notes(clerk);
    const forget = { method: "DELETE" };
    expect((await admin.request(`${path}/memories/${note?.id}`, forget)).status).toBe(404);
    expect((await clerk.request(`${path}/memories/${note?.id}`, forget)).status).toBe(204);
    expect(await ask(clerk)).not.toContain("one sentence");
  });

  it("goes when the account does, with their conversations", async () => {
    const { clerk, remember, ask } = await setUp();
    await remember(clerk, "Answer in one sentence");
    await ask(clerk);
    const me = (await (await clerk.request("/api/me")).json()) as { id: string };
    await app.get(PeopleService).announceRemoved(app.get(DB), me.id);
    // The hotel forgot them too: they no longer reach its notes, so look as the database does.
    const left = await app.get(DB).execute(
      `select count(*)::int as kept from (select id from assistant.memories
        union all select id from assistant.conversations) as theirs`,
    );
    expect(left.rows).toEqual([{ kept: 0 }]);
  });

  it("keeps no guest data, and only a few notes", async () => {
    const { clerk, remember } = await setUp();
    for (const note of ["Ana Gil wants late checkout", "Write to ana@example.com"]) {
      expect((await remember(clerk, note)).status).toBe(422);
    }
    for (let number = 0; number < 20; number++) await remember(clerk, `Note ${number}`);
    expect((await remember(clerk, "One too many")).status).toBe(409);
    expect((await remember(new Browser(), "Anything")).status).toBe(401);
  });

  it("is only saved by the person: the model shows it", async () => {
    const { clerk, path, notes } = await setUp();
    const calls = (note: string) => ({
      stop: "tool_use" as const,
      content: [{ type: "tool_use" as const, id: "1", name: "open_memory_form", input: { note } }],
    });
    const say = async () => {
      const body = { text: "Remember it" };
      const response = await clerk.request(`${path}/messages`, { method: "POST", body });
      return (await response.json()) as { form?: object };
    };
    replies = [calls("Short answers")];
    expect((await say()).form).toEqual({ kind: "memory", note: "Short answers" });
    expect(await notes(clerk)).toEqual([]);
    replies = [calls("Ana Gil likes tea")];
    expect((await say()).form).toBeUndefined();
  });
});
