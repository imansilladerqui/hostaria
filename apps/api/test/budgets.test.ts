import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelClient } from "../src/kernel/ai/model.js";
import { costUsd } from "../src/kernel/ai/price.js";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { ADMIN, Browser, resetData, startApp } from "./harness.js";

const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
// $0.60 each time at Haiku's price.
const USED = {
  inputTokens: 1_000_000,
  outputTokens: 1_000_000,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

let app: INestApplication;
let sent: string[];
let calls: number;

beforeAll(async () => {
  app = await startApp();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await resetData(app);
  sent = [];
  calls = 0;
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
    sent.push(mail.text);
    return {};
  });
  const model = app.get(ModelClient);
  vi.spyOn(model, "ready", "get").mockReturnValue(true);
  vi.spyOn(model, "complete").mockImplementation(async () => {
    calls++;
    const content = [{ type: "text" as const, text: "Hi" }];
    return { model: "test-model", content, stop: "end", usage: USED };
  });
});
afterAll(() => app.close());

const setUp = async () => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const made = await admin.request("/api/hotels", { method: "POST", body: HOTEL });
  const { id: hotel } = (await made.json()) as { id: string };
  const ask = (who = admin) =>
    who.request(`/api/hotels/${hotel}/assistant/messages`, {
      method: "POST",
      body: { text: "Hello" },
    });
  const limit = (limitUsd: number, who = admin) =>
    who.request(`/api/assistant/budgets/${hotel}`, { method: "PUT", body: { limitUsd } });
  const month = async () => (await admin.request("/api/assistant/budgets")).json();
  return { admin, hotel, ask, limit, month };
};

describe("spending on the AI", () => {
  it("is counted per hotel, and stops at the limit before calling the model", async () => {
    const { hotel, ask, month } = await setUp();
    expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(200);
    const refused = await ask();
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: "aiLimit" });
    expect(calls).toBe(2);
    expect(await month()).toEqual({
      defaultUsd: 1,
      hotels: [{ hotelId: hotel, enabled: true, answers: 2, spentUsd: 1.2, limitUsd: 1 }],
    });
  });

  it("follows the limit an administrator sets, zero included", async () => {
    const { hotel, ask, limit, month } = await setUp();
    expect((await limit(0)).status).toBe(204);
    expect((await ask()).status).toBe(429);
    expect(await month()).toMatchObject({
      hotels: [{ hotelId: hotel, answers: 0, spentUsd: 0, limitUsd: 0 }],
    });
    expect((await limit(5)).status).toBe(204);
    expect((await ask()).status).toBe(200);
    expect((await limit(-1)).status).toBe(422);
  });

  it("is switched off and on, keeping the limit", async () => {
    const { admin, hotel, ask, limit, month } = await setUp();
    const turn = (enabled?: boolean) =>
      admin.request(`/api/assistant/budgets/${hotel}`, { method: "PUT", body: { enabled } });
    const chat = async () => (await admin.request(`/api/hotels/${hotel}/assistant`)).json();
    expect((await turn(false)).status).toBe(204);
    const refused = await ask();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "aiOff" });
    expect(calls).toBe(0);
    expect(await chat()).toMatchObject({ ready: false, off: true });
    const status = await admin.request(`/api/hotels/${hotel}/assistant/status`);
    expect(await status.json()).toEqual({ off: true });
    await limit(5);
    expect(await month()).toMatchObject({ hotels: [{ enabled: false, limitUsd: 5 }] });
    expect((await turn(true)).status).toBe(204);
    expect((await ask()).status).toBe(200);
    expect(await chat()).toMatchObject({ ready: true, off: false });
    expect(await month()).toMatchObject({ hotels: [{ enabled: true, limitUsd: 5 }] });
    expect((await turn()).status).toBe(422);
  });

  it("is seen and changed only by platform administrators", async () => {
    const { admin, hotel, limit } = await setUp();
    const staff = { email: "mar@example.com", name: "Mar Sol", role: "manager" };
    await admin.request(`/api/hotels/${hotel}/staff`, { method: "POST", body: staff });
    const token = /invitation#([\w-]+)/.exec(sent.at(-1) ?? "")?.[1];
    const password = "green-river-kettle-moon-17";
    await new Browser().request("/api/invitations/accept", {
      method: "POST",
      body: { token, password },
    });
    const manager = new Browser();
    await manager.login(password, staff.email);
    expect((await manager.request("/api/assistant/budgets")).status).toBe(403);
    expect((await limit(9, manager)).status).toBe(403);
    const body = { enabled: false };
    const off = await manager.request(`/api/assistant/budgets/${hotel}`, { method: "PUT", body });
    expect(off.status).toBe(403);
    expect((await new Browser().request("/api/assistant/budgets")).status).toBe(401);
  });

  it("prices each kind of token", () => {
    const million = 1_000_000;
    const all = {
      inputTokens: million,
      outputTokens: million,
      cacheReadTokens: million,
      cacheWriteTokens: million,
    };
    expect(costUsd(all)).toBeCloseTo(0.735);
  });
});
