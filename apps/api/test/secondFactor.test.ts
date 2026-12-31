import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import { removeSecondFactors } from "../src/modules/platform/secondFactor/reset.js";
import { SecondFactorRule } from "../src/modules/platform/secondFactor/rule.js";
import { SoftwarePasskey } from "./authenticator.js";
import { ADMIN, authorize, Browser, resetData, startApp, URL_BASE } from "./harness.js";

let app: INestApplication;
beforeAll(async () => {
  app = await startApp();
});
beforeEach(() => resetData(app));
afterAll(() => app.close());

const post = (browser: Browser, path: string, body?: unknown, origin?: string) =>
  browser.request(path, { method: "POST", body: body ?? {}, origin });
const json = async <T>(response: Response) => (await response.json()) as T;
const status = async (browser: Browser, path: string) => (await browser.request(path)).status;

const signedIn = async () => {
  const browser = new Browser();
  expect((await browser.login()).status).toBe(200);
  return browser;
};

const addPasskey = async (browser: Browser, device = new SoftwarePasskey(URL_BASE)) => {
  const options = await post(browser, "/api/factors/passkey/options", {});
  const { challenge, user } = await json<{ challenge: string; user: { id: string } }>(options);
  const added = await post(browser, "/api/factors/passkey", {
    response: device.register(challenge, user.id),
  });
  expect(added.status).toBe(204);
  return device;
};

const passwordStep = async () => {
  const browser = new Browser();
  const response = await browser.login();
  return { browser, body: await json<{ secondFactor?: string[] }>(response) };
};

const usePasskey = async (browser: Browser, device: SoftwarePasskey) => {
  const options = await post(browser, "/api/session/passkey/options");
  const { challenge, allowCredentials } = await json<{
    challenge: string;
    allowCredentials: { transports: string[] }[];
  }>(options);
  // Without this the browser offers phones and security keys before the fingerprint.
  expect(allowCredentials[0]?.transports).toEqual(["internal", "hybrid"]);
  return post(browser, "/api/session/passkey", { response: device.assert(challenge) });
};

const factorsOf = async (browser: Browser) =>
  (await json<{ factors: { id: string }[] }>(await browser.request("/api/factors"))).factors;

describe("choosing a second factor", () => {
  it("is off until the person adds one", async () => {
    const { body, browser } = await passwordStep();
    expect(body.secondFactor).toBeUndefined();
    expect(await status(browser, "/api/me")).toBe(200);
  });

  it("asks for the password again", async () => {
    const browser = await signedIn();
    const response = await post(browser, "/api/factors/passkey/options", { password: "wrong" });
    expect(response.status).toBe(403);
  });

  it("does not ask for it just after signing in", async () => {
    const browser = await signedIn();
    expect((await post(browser, "/api/factors/passkey/options", {})).status).toBe(200);
  });

  it("asks for it once the sign-in is old", async () => {
    const browser = await signedIn();
    await app
      .get<Database>(DB)
      .execute(sql`update platform.sessions set created_at = now() - interval '11 minutes'`);
    const response = await post(browser, "/api/factors/passkey/options", {});
    expect(response.status).toBe(403);
    expect(await json<{ code: string }>(response)).toMatchObject({ code: "passwordNeeded" });
  });

  it("ends the other browser sessions when the first one is added", async () => {
    const other = await signedIn();
    const browser = await signedIn();
    await addPasskey(browser);
    expect(await status(other, "/api/me")).toBe(401);
    expect(await status(browser, "/api/me")).toBe(200);
  });

  it("cannot be done by an assistant or the terminal", async () => {
    const browser = await signedIn();
    const { access_token: token } = await authorize(browser, "api");
    const response = await fetch(`${URL_BASE}/api/factors`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("refuses a request from another site", async () => {
    const browser = await signedIn();
    const body = { password: ADMIN.password };
    const response = await post(browser, "/api/factors/passkey/options", body, "https://evil.test");
    expect(response.status).toBe(403);
  });
});

describe("passkey", () => {
  it("gives no session for the password alone", async () => {
    await addPasskey(await signedIn());
    const { browser, body } = await passwordStep();
    expect(body.secondFactor).toEqual(["passkey"]);
    expect(await status(browser, "/api/me")).toBe(401);
  });

  it("completes the sign-in", async () => {
    const device = await addPasskey(await signedIn());
    const { browser } = await passwordStep();
    expect((await usePasskey(browser, device)).status).toBe(204);
    expect(await status(browser, "/api/me")).toBe(200);
  });

  it("rejects another device", async () => {
    await addPasskey(await signedIn());
    const { browser } = await passwordStep();
    expect((await usePasskey(browser, new SoftwarePasskey(URL_BASE))).status).toBe(401);
    expect(await status(browser, "/api/me")).toBe(401);
  });

  it("rejects an answer made for another site", async () => {
    const device = new SoftwarePasskey(URL_BASE);
    await addPasskey(await signedIn(), device);
    const { browser } = await passwordStep();
    Object.assign(device, { origin: "https://evil.test" });
    expect((await usePasskey(browser, device)).status).toBe(401);
  });

  it("stops after five attempts", async () => {
    const device = await addPasskey(await signedIn());
    const { browser } = await passwordStep();
    for (let i = 0; i < 5; i++) await usePasskey(browser, new SoftwarePasskey(URL_BASE));
    expect((await usePasskey(browser, device)).status).toBe(401);
  });

  it("cannot be reached without the password step", async () => {
    await addPasskey(await signedIn());
    expect((await post(new Browser(), "/api/session/passkey/options")).status).toBe(401);
  });
});

const passwordless = async (device: SoftwarePasskey, browser = new Browser()) => {
  const options = await post(browser, "/api/session/passwordless/options");
  const { challenge } = await json<{ challenge: string }>(options);
  const response = device.assert(challenge);
  const done = await post(browser, "/api/session/passwordless", { response });
  return { browser, response, done };
};

describe("signing in with the passkey alone", () => {
  it("asks the browser for this device's passkey first", async () => {
    const options = await post(new Browser(), "/api/session/passwordless/options");
    expect(await json<{ hints: string[] }>(options)).toMatchObject({ hints: ["client-device"] });
  });

  it("needs neither email nor password", async () => {
    const device = await addPasskey(await signedIn());
    const { browser, done } = await passwordless(device);
    expect(done.status).toBe(204);
    expect(await status(browser, "/api/me")).toBe(200);
  });

  it("rejects a passkey this account does not have", async () => {
    const jane = await signedIn();
    await addPasskey(jane);
    const stranger = new SoftwarePasskey(URL_BASE);
    const [factor] = await factorsOf(jane);
    expect(factor).toBeDefined();
    const { browser, done } = await passwordless(stranger);
    expect(done.status).toBe(401);
    expect(await status(browser, "/api/me")).toBe(401);
  });

  it("accepts an answer only once", async () => {
    const device = await addPasskey(await signedIn());
    const { response } = await passwordless(device);
    const replay = new Browser();
    await post(replay, "/api/session/passwordless/options");
    const again = await post(replay, "/api/session/passwordless", { response });
    expect(again.status).toBe(401);
  });

  it("does not let the password step's cookie skip the passkey", async () => {
    const device = await addPasskey(await signedIn());
    const { browser } = await passwordStep();
    const response = device.assert("anything");
    expect((await post(browser, "/api/session/passwordless", { response })).status).toBe(401);
    expect(await status(browser, "/api/me")).toBe(401);
  });

  it("stops working once the passkey is removed", async () => {
    const browser = await signedIn();
    const device = await addPasskey(browser);
    await post(browser, "/api/factors/disable", {});
    expect((await passwordless(device)).done.status).toBe(401);
  });
});

const confirmation = async (browser: Browser, device: SoftwarePasskey) => {
  const options = await post(browser, "/api/factors/confirm/options");
  const { challenge } = await json<{ challenge: string }>(options);
  return { assertion: device.assert(challenge) };
};

const age = () =>
  app
    .get<Database>(DB)
    .execute(sql`update platform.sessions set created_at = now() - interval '11 minutes'`);

describe("confirming a change", () => {
  it("takes the passkey instead of the password once there is one", async () => {
    const browser = await signedIn();
    const device = await addPasskey(browser);
    await age();
    const disable = (body: unknown) => post(browser, "/api/factors/disable", body);
    const withPassword = await disable({ password: ADMIN.password });
    expect(withPassword.status).toBe(403);
    expect(await json<{ code: string }>(withPassword)).toMatchObject({ code: "passkeyNeeded" });
    expect((await disable(await confirmation(browser, device))).status).toBe(204);
  });

  it("rejects another device", async () => {
    const browser = await signedIn();
    await addPasskey(browser);
    await age();
    const proof = await confirmation(browser, new SoftwarePasskey(URL_BASE));
    expect((await post(browser, "/api/factors/disable", proof)).status).toBe(401);
  });

  it("is always asked to invite an administrator", async () => {
    const browser = await signedIn();
    const device = await addPasskey(browser);
    const person = { name: "John Roe", email: "john@example.com" };
    expect((await post(browser, "/api/admins", person)).status).toBe(403);
    const proof = await confirmation(browser, device);
    expect((await post(browser, "/api/admins", { ...person, ...proof })).status).toBe(201);
  });
});

describe("removing", () => {
  it("goes back to password only", async () => {
    const browser = await signedIn();
    await addPasskey(browser);
    const [factor] = await factorsOf(browser);
    const path = `/api/factors/${factor?.id}/remove`;
    expect((await post(browser, path, { password: "wrong" })).status).toBe(403);
    expect((await post(browser, path, {})).status).toBe(204);
    expect((await passwordStep()).body.secondFactor).toBeUndefined();
  });

  it("can be switched off entirely, with the password", async () => {
    const browser = await signedIn();
    await addPasskey(browser);
    await addPasskey(browser);
    const disable = (body: unknown) => post(browser, "/api/factors/disable", body);
    expect((await disable({ password: "wrong" })).status).toBe(403);
    expect((await disable({})).status).toBe(204);
    expect(await factorsOf(browser)).toEqual([]);
    expect((await passwordStep()).body.secondFactor).toBeUndefined();
  });

  it("can be done on the server for a lost device, closing everything", async () => {
    const browser = await signedIn();
    await addPasskey(browser);
    const { access_token: token } = await authorize(browser, "api");
    expect(await removeSecondFactors(app.get<Database>(DB), ADMIN.email)).toBe(1);
    expect(await status(browser, "/api/me")).toBe(401);
    const terminal = await fetch(`${URL_BASE}/api/me`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(terminal.status).toBe(401);
    expect((await passwordStep()).body.secondFactor).toBeUndefined();
  });
});

describe("compulsory for administrators", () => {
  beforeEach(() => {
    app.get(SecondFactorRule).enforced = true;
  });
  afterEach(() => {
    app.get(SecondFactorRule).enforced = false;
  });

  it("leaves only what is needed to add it, from the browser, an app and an assistant", async () => {
    // Authorized before the rule applied to them.
    app.get(SecondFactorRule).enforced = false;
    const admin = await signedIn();
    const cli = await authorize(admin, "api");
    const ai = await authorize(admin, "mcp");
    app.get(SecondFactorRule).enforced = true;

    const me = await json<{ secondFactorMissing: boolean }>(await admin.request("/api/me"));
    expect(me.secondFactorMissing).toBe(true);
    for (const path of ["/api/admins", "/api/hotels", "/api/overview", "/api/connections"]) {
      expect(await status(admin, path)).toBe(403);
    }
    const asApp = await fetch(`${URL_BASE}/api/connections`, {
      headers: { authorization: `Bearer ${cli.access_token}` },
    });
    expect(asApp.status).toBe(403);
    const asAssistant = await fetch(`${URL_BASE}/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${ai.access_token}` },
    });
    expect(asAssistant.status).toBe(403);

    await addPasskey(admin);
    expect(await status(admin, "/api/admins")).toBe(200);
  });

  it("cannot be turned off, and another device can replace the first", async () => {
    const admin = await signedIn();
    await addPasskey(admin);
    const [first] = await factorsOf(admin);
    expect((await post(admin, "/api/factors/disable")).status).toBe(409);
    expect((await post(admin, `/api/factors/${first?.id}/remove`)).status).toBe(409);
    await addPasskey(admin);
    expect((await post(admin, `/api/factors/${first?.id}/remove`)).status).toBe(204);
  });
});
