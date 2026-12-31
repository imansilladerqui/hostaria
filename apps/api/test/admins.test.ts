import { readFile, rm } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Mail, MailClient } from "../src/kernel/mail/mailClient.js";
import { ADMIN, authorize, Browser, resetData, startApp, URL_BASE } from "./harness.js";

let app: INestApplication;

beforeAll(async () => {
  app = await startApp();
});
beforeEach(() => resetData(app));
afterAll(() => app.close());

const JOHN = {
  email: "john@example.com",
  name: "John Roe",
  password: "green-river-kettle-moon-17",
};

const signedIn = async (email = ADMIN.email, password = ADMIN.password) => {
  const browser = new Browser();
  expect((await browser.login(password, email)).status).toBe(200);
  return browser;
};
const json = async <T>(response: Response) => (await response.json()) as T;
const invite = (browser: Browser, password = ADMIN.password, email = JOHN.email) =>
  browser.request("/api/admins", { method: "POST", body: { email, name: JOHN.name, password } });
const tokenOf = async (response: Response) =>
  new URL((await json<{ url: string }>(response)).url).hash.slice(1);
const accept = (token: string, password = JOHN.password) =>
  new Browser().request("/api/invitations/accept", { method: "POST", body: { token, password } });
const admins = async (browser: Browser) =>
  json<{ id: string; email: string; invited: boolean }[]>(await browser.request("/api/admins"));

describe("inviting an administrator", () => {
  it("lets them choose a password and then administer", async () => {
    const jane = await signedIn();
    const token = await tokenOf(await invite(jane));
    expect((await admins(jane)).map((admin) => admin.invited)).toEqual([false, true]);
    expect((await accept(token)).status).toBe(204);
    const john = await signedIn(JOHN.email, JOHN.password);
    expect((await admins(john)).map((admin) => admin.invited)).toEqual([false, false]);
  });

  it("works once", async () => {
    const token = await tokenOf(await invite(await signedIn()));
    await accept(token);
    expect((await accept(token, "another-long-password-91")).status).toBe(410);
  });

  it("rejects a weak password and keeps the link alive", async () => {
    const token = await tokenOf(await invite(await signedIn()));
    expect((await accept(token, "short")).status).toBe(422);
    expect((await accept(token)).status).toBe(204);
  });

  it("asks for the inviter's password", async () => {
    expect((await invite(await signedIn(), "wrong")).status).toBe(403);
  });

  it("refuses an email that already has an account", async () => {
    expect((await invite(await signedIn(), ADMIN.password, ADMIN.email)).status).toBe(409);
  });

  it("can be cancelled, which kills the link", async () => {
    const jane = await signedIn();
    const token = await tokenOf(await invite(jane));
    const john = (await admins(jane)).find((admin) => admin.invited);
    const path = `/api/admins/${john?.id}/invitation`;
    expect((await jane.request(path, { method: "DELETE" })).status).toBe(204);
    expect((await accept(token)).status).toBe(410);
    expect(await admins(jane)).toHaveLength(1);
  });

  it("cannot remove an admin who already joined", async () => {
    const jane = await signedIn();
    const [first] = await admins(jane);
    const response = await jane.request(`/api/admins/${first?.id}/invitation`, {
      method: "DELETE",
    });
    expect(response.status).toBe(404);
  });
});

describe("activity of everyone", () => {
  it("shows what each person did", async () => {
    const jane = await signedIn();
    await accept(await tokenOf(await invite(jane)));
    await signedIn(JOHN.email, JOHN.password);
    const entries = await json<{ actorName: string; action: string }[]>(
      await jane.request("/api/activity/all"),
    );
    expect(entries.map((entry) => `${entry.actorName}: ${entry.action}`)).toEqual([
      "John Roe: session.started",
      "John Roe: admin.joined",
      "Jane Doe: admin.invited",
      "Jane Doe: session.started",
    ]);
  });

  it.each(["/api/activity/all", "/api/admins"])("%s needs a browser session", async (path) => {
    expect((await new Browser().request(path)).status).toBe(401);
    const { access_token: token } = await authorize(await signedIn(), "api");
    const response = await fetch(`${URL_BASE}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });
});

describe("sending the invitation", () => {
  const send = (browser: Browser, token: string) =>
    browser.request("/api/invitations/send", { method: "POST", body: { token } });

  it("keeps the message on this machine while there is no mail service", async () => {
    const jane = await signedIn();
    const token = await tokenOf(await invite(jane));
    const response = await send(jane, token);
    expect(response.status).toBe(200);
    const { savedAs } = (await response.json()) as { savedAs: string };
    const file = new URL(`../../../${savedAs}`, import.meta.url);
    expect(await readFile(file, "utf8")).toContain(`/invitation#${token}`);
    await rm(file);
  });

  it("sends a new link again, and the old one stops working", async () => {
    const sent: Mail[] = [];
    const spy = vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
      sent.push(mail);
      return {};
    });
    const jane = await signedIn();
    const old = await tokenOf(await invite(jane));
    const id = (await admins(jane)).find((admin) => admin.invited)?.id ?? "";
    const resend = await jane.request(`/api/admins/${id}/invitation/resend`, { method: "POST" });
    expect(resend.status).toBe(200);
    const fresh = /invitation#([\w-]+)/.exec(sent[0]?.text ?? "")?.[1] ?? "";
    expect((await accept(old)).status).toBe(410);
    expect((await accept(fresh)).status).toBe(204);
    spy.mockRestore();
  });

  it("mails the link to the invited person, with their template", async () => {
    const sent: Mail[] = [];
    const spy = vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
      sent.push(mail);
      return {};
    });
    const jane = await signedIn();
    const token = await tokenOf(await invite(jane));
    expect((await send(jane, token)).status).toBe(200);
    expect(sent).toMatchObject([{ to: JOHN.email }]);
    expect(sent[0]?.text).toContain(`/invitation#${token}`);
    expect((await send(jane, "not-a-real-token")).status).toBe(410);
    expect((await send(new Browser(), token)).status).toBe(401);
    spy.mockRestore();
  });
});
