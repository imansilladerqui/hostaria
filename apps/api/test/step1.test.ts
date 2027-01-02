import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import { createFirstAdmin } from "../src/modules/platform/firstAdmin.js";
import { ADMIN, authorize, Browser, resetData, startApp, URL_BASE } from "./harness.js";

let app: INestApplication;

beforeAll(async () => {
  app = await startApp();
});
beforeEach(() => resetData(app));
afterAll(() => app.close());

const signedIn = async () => {
  const browser = new Browser();
  expect((await browser.login()).status).toBe(200);
  return browser;
};

const withToken = (token: string, path: string, method = "GET", body?: unknown) =>
  fetch(`${URL_BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

const mcpClient = async (token: string) => {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${URL_BASE}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
};

const call = async (client: Client, name: string, args: Record<string, string> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return (result.content as { text: string }[])[0]?.text ?? "";
};

const currentName = async (browser: Browser) =>
  ((await (await browser.request("/api/me")).json()) as { name: string }).name;

const pending = async (browser: Browser) =>
  (await (await browser.request("/api/proposals")).json()) as { id: string }[];

/** The log without the sign-ins. */
const changes = async (browser: Browser) =>
  (
    (await (await browser.request("/api/activity")).json()) as { action: string; channel: string }[]
  ).filter((entry) => entry.action !== "session.started");

describe("first administrator", () => {
  it("rejects a second attempt", async () => {
    const db = app.get<Database>(DB);
    await expect(createFirstAdmin(db, { ...ADMIN, email: "other@example.com" })).rejects.toThrow(
      "already an admin",
    );
  });

  it("rejects a short password", async () => {
    const db = app.get<Database>(DB);
    await expect(createFirstAdmin(db, { ...ADMIN, password: "short" })).rejects.toThrow("14");
  });
});

describe("signed out", () => {
  it.each([
    ["GET", "/api/me"],
    ["PATCH", "/api/me/name"],
    ["PATCH", "/api/me/look"],
    ["GET", "/api/connections"],
    ["GET", "/api/proposals"],
    ["GET", "/api/activity"],
  ])("%s %s answers 401", async (method, path) => {
    const response = await new Browser().request(path, {
      method,
      body: method === "GET" ? undefined : { name: "Other" },
    });
    expect(response.status).toBe(401);
  });

  it("the MCP answers 401 and says where to ask for permission", async () => {
    const response = await fetch(`${URL_BASE}/mcp`, { method: "POST" });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("publishes how to authorize", async () => {
    const response = await fetch(`${URL_BASE}/.well-known/oauth-authorization-server`);
    const metadata = (await response.json()) as Record<string, unknown>;
    expect(metadata.registration_endpoint).toBe(`${URL_BASE}/oauth/reg`);
    expect(metadata.code_challenge_methods_supported).toContain("S256");
  });
});

describe("screen", () => {
  it("signs in, renames, shows in the log and signs out", async () => {
    const browser = await signedIn();
    expect(await currentName(browser)).toBe(ADMIN.name);
    const renamed = await browser.request("/api/me/name", {
      method: "PATCH",
      body: { name: "Jane D." },
    });
    expect(renamed.status).toBe(200);
    const log = await changes(browser);
    expect(log).toMatchObject([{ channel: "ui", detail: { from: ADMIN.name, to: "Jane D." } }]);
    await browser.request("/api/session", { method: "DELETE" });
    expect((await browser.request("/api/me")).status).toBe(401);
  });

  it("keeps the language and theme in the account, for whatever browser they use next", async () => {
    const browser = await signedIn();
    const save = (body: unknown) => browser.request("/api/me/look", { method: "PATCH", body });
    expect((await save({ language: "fr" })).status).toBe(422);
    expect((await save({})).status).toBe(422);
    expect((await save({ language: "es", theme: "dark" })).status).toBe(204);
    expect((await save({ theme: "light" })).status).toBe(204);

    const other = new Browser();
    const signIn = await other.login();
    expect(signIn.headers.getSetCookie().join()).toMatch(/lang=es;.*theme=light;/);
    const me = await other.request("/api/me");
    expect(await me.json()).toMatchObject({ language: "es", theme: "light" });
    expect(me.headers.getSetCookie().join()).toContain("lang=es;");
  });

  it("rejects changes asked from another website", async () => {
    const browser = await signedIn();
    const response = await browser.request("/api/me/name", {
      method: "PATCH",
      body: { name: "Intruder" },
      origin: "https://other.example",
    });
    expect(response.status).toBe(403);
    expect(await currentName(browser)).toBe(ADMIN.name);
  });

  it("throttles after five wrong passwords", async () => {
    const browser = new Browser();
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await browser.login("wrong", "nobody@example.com")).status).toBe(401);
    }
    expect((await browser.login("wrong", "nobody@example.com")).status).toBe(429);
  });
});

describe("AI over MCP", () => {
  it("proposes, changes nothing until the person confirms, and is logged as AI", async () => {
    const browser = await signedIn();
    const { access_token: token } = await authorize(browser, "mcp");
    const client = await mcpClient(token);
    expect(await call(client, "whoami")).toContain(ADMIN.email);
    expect(await call(client, "change_name", { name: "Jane AI" })).toContain("not applied");
    expect(await currentName(browser)).toBe(ADMIN.name);

    const [proposal] = await pending(browser);
    const confirm = () =>
      browser.request(`/api/proposals/${proposal?.id}/confirm`, { method: "POST" });
    expect((await confirm()).status).toBe(204);
    expect(await currentName(browser)).toBe("Jane AI");
    expect((await confirm()).status).toBe(409);
    const log = await changes(browser);
    expect(log).toMatchObject([{ channel: "ai", clientName: "Test assistant" }]);
    await client.close();
  });

  it("its token does not work on the API: it cannot confirm itself", async () => {
    const browser = await signedIn();
    const { access_token: token } = await authorize(browser, "mcp");
    const client = await mcpClient(token);
    await call(client, "change_name", { name: "Jane AI" });
    const [proposal] = await pending(browser);
    expect((await withToken(token, "/api/me")).status).toBe(401);
    expect((await withToken(token, `/api/proposals/${proposal?.id}/confirm`, "POST")).status).toBe(
      401,
    );
    expect((await withToken(token, "/api/me/name", "PATCH", { name: "X and Y" })).status).toBe(401);
    expect(await currentName(browser)).toBe(ADMIN.name);
    await client.close();
  });

  it("after revoking, the next request fails and cannot be refreshed", async () => {
    const browser = await signedIn();
    const access = await authorize(browser, "mcp");
    const client = await mcpClient(access.access_token);
    const { apps } = (await (await browser.request("/api/connections")).json()) as {
      apps: { id: string; clientName: string }[];
    };
    expect(apps).toMatchObject([{ clientName: "Test assistant" }]);
    const revoked = await browser.request(`/api/connections/apps/${apps[0]?.id}`, {
      method: "DELETE",
    });
    expect(revoked.status).toBe(204);
    await expect(call(client, "whoami")).rejects.toThrow();
    expect((await access.refresh()).access_token).toBeUndefined();
  });

  it("does not register apps receiving the grant over http outside the machine", async () => {
    const response = await new Browser().request("/oauth/reg", {
      method: "POST",
      body: { redirect_uris: ["http://evil.example/callback"] },
    });
    expect(response.status).toBe(400);
  });
});

describe("terminal", () => {
  it("its token reads and renames, but cannot confirm proposals", async () => {
    const browser = await signedIn();
    const { access_token: token } = await authorize(browser, "api");
    expect((await withToken(token, "/api/me")).status).toBe(200);
    expect((await withToken(token, "/api/me/name", "PATCH", { name: "Jane CLI" })).status).toBe(
      200,
    );
    expect(await currentName(browser)).toBe("Jane CLI");
    expect((await withToken(token, "/api/proposals")).status).toBe(401);
    expect((await withToken(token, "/mcp", "POST", {})).status).toBe(401);
  });
});
