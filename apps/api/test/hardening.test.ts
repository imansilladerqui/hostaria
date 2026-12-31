import type { INestApplication } from "@nestjs/common";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import { type Mail, MailClient } from "../src/kernel/mail/mailClient.js";
import { CleanupService } from "../src/modules/platform/cleanup.service.js";
import { oauthRecords } from "../src/modules/platform/schema.js";
import { ADMIN, authorize, Browser, resetData, startApp, URL_BASE } from "./harness.js";

let app: INestApplication;

beforeAll(async () => {
  app = await startApp();
});
beforeEach(() => resetData(app));
afterAll(() => app.close());

const JOHN = { email: "john@example.com", name: "John Roe" };
const NEW_PASSWORD = "green-river-kettle-moon-17";

const signedIn = async (email = ADMIN.email, password = ADMIN.password) => {
  const browser = new Browser();
  expect((await browser.login(password, email)).status).toBe(200);
  return browser;
};
const post = (browser: Browser, path: string, body: unknown) =>
  browser.request(path, { method: "POST", body });
const caught = () => {
  const sent: Mail[] = [];
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
    sent.push(mail);
    return {};
  });
  return sent;
};
const linkIn = (mail: Mail | undefined) => /#([\w-]+)/.exec(mail?.text ?? "")?.[1] ?? "";

const addJohn = async (jane: Browser) => {
  const invited = await post(jane, "/api/admins", { ...JOHN, password: ADMIN.password });
  const { url } = (await invited.json()) as { url: string };
  await post(new Browser(), "/api/invitations/accept", {
    token: new URL(url).hash.slice(1),
    password: NEW_PASSWORD,
  });
  const list = (await (await jane.request("/api/admins")).json()) as {
    id: string;
    email: string;
  }[];
  return list.find((admin) => admin.email === JOHN.email)?.id ?? "";
};

describe("removing an administrator", () => {
  it("cuts their access at once", async () => {
    const jane = await signedIn();
    const id = await addJohn(jane);
    const john = await signedIn(JOHN.email, NEW_PASSWORD);
    const app_ = await authorize(john, "api");
    const path = `/api/admins/${id}/remove`;
    expect((await post(jane, path, { password: "wrong" })).status).toBe(403);
    expect((await post(jane, path, { password: ADMIN.password })).status).toBe(204);
    expect((await john.request("/api/me")).status).toBe(401);
    const me = await fetch(`${URL_BASE}/api/me`, {
      headers: { authorization: `Bearer ${app_.access_token}` },
    });
    expect(me.status).toBe(401);
  });

  it("never removes yourself", async () => {
    const jane = await signedIn();
    const { id } = (await (await jane.request("/api/me")).json()) as { id: string };
    const response = await post(jane, `/api/admins/${id}/remove`, { password: ADMIN.password });
    expect(response.status).toBe(409);
  });
});

describe("passwords", () => {
  it("changes with the current one, and signs other browsers out", async () => {
    const sent = caught();
    const here = await signedIn();
    const elsewhere = await signedIn();
    const change = (body: object) => post(here, "/api/password", body);
    expect((await change({ newPassword: NEW_PASSWORD })).status).toBe(403);
    expect((await change({ password: "wrong", newPassword: NEW_PASSWORD })).status).toBe(403);
    expect((await change({ password: ADMIN.password, newPassword: "short" })).status).toBe(422);
    const done = await change({ password: ADMIN.password, newPassword: NEW_PASSWORD });
    expect(done.status).toBe(204);
    expect((await elsewhere.request("/api/me")).status).toBe(401);
    expect((await here.request("/api/me")).status).toBe(200);
    await signedIn(ADMIN.email, NEW_PASSWORD);
    // One notice, for the change that happened and none for the refused ones.
    expect(sent.map((mail) => [mail.to, mail.subject])).toEqual([
      [ADMIN.email, "Your hostar.ia password was changed"],
    ]);
    vi.restoreAllMocks();
  });

  it("is recovered by a link that works once", async () => {
    const sent = caught();
    const old = await signedIn();
    const forgot = (email: string) => post(new Browser(), "/api/password/forgot", { email });
    expect((await forgot("nobody@example.com")).status).toBe(204);
    expect((await forgot(ADMIN.email)).status).toBe(204);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.to).toBe(ADMIN.email);
    const reset = (password: string) =>
      post(new Browser(), "/api/password/reset", { token: linkIn(sent[0]), password });
    expect((await reset(NEW_PASSWORD)).status).toBe(204);
    expect((await reset("another-long-password-91")).status).toBe(410);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.subject).toBe("Your hostar.ia password was changed");
    expect((await old.request("/api/me")).status).toBe(401);
    await signedIn(ADMIN.email, NEW_PASSWORD);
    vi.restoreAllMocks();
  });
});

describe("password guessing", () => {
  const attempt = (ip: string, password: string) =>
    fetch(`${URL_BASE}/api/session`, {
      method: "POST",
      headers: { origin: URL_BASE, "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ email: ADMIN.email, password }),
    });

  it("from one address does not lock the owner out from another", async () => {
    for (let i = 0; i < 5; i++) await attempt("203.0.113.1", "wrong");
    expect((await attempt("203.0.113.1", ADMIN.password)).status).toBe(429);
    expect((await attempt("203.0.113.2", ADMIN.password)).status).toBe(200);
  });

  it("is counted by the last address, not by what the caller put before it", async () => {
    for (let i = 0; i < 5; i++) await attempt(`198.51.100.${i}, 203.0.113.9`, "wrong");
    expect((await attempt("198.51.100.99, 203.0.113.9", "wrong")).status).toBe(429);
  });

  it("shows up in the owner's activity", async () => {
    await new Browser().login("wrong");
    const log = (await (await (await signedIn()).request("/api/activity")).json()) as {
      action: string;
    }[];
    expect(log.map((entry) => entry.action)).toContain("session.failed");
  });
});

describe("applications", () => {
  it("may not call themselves after us", async () => {
    const response = await post(new Browser(), "/oauth/reg", {
      client_name: "H0star.ia terminal".replace("0", "o"),
      redirect_uris: ["http://127.0.0.1:5000/callback"],
    });
    expect(response.status).toBe(400);
  });

  it("are forgotten if nobody authorized them", async () => {
    const jane = await signedIn();
    await authorize(jane, "api");
    const db = app.get<Database>(DB);
    const issued = Math.floor(Date.now() / 1000) - 2 * 24 * 60 * 60;
    await db.insert(oauthRecords).values({
      model: "Client",
      id: "unused",
      payload: { client_id: "unused", client_id_issued_at: issued },
    });
    await app.get(CleanupService).run();
    const rows = await db.select().from(oauthRecords);
    expect(rows.some((row) => row.id === "unused")).toBe(false);
    expect(rows.filter((row) => row.model === "Client")).toHaveLength(1);
  });
});

describe("profile photo", () => {
  const upload = (browser: Browser, image: Buffer) =>
    browser.request("/api/me/avatar", {
      method: "PUT",
      body: { image: image.toString("base64") },
    });
  const picture = (width: number) =>
    sharp({ create: { width, height: width, channels: 3, background: "red" } });

  it("is redrawn: a small square with no metadata", async () => {
    const jane = await signedIn();
    const original = await picture(128)
      .withExif({ IFD0: { Copyright: "secret-place" } })
      .jpeg()
      .toBuffer();
    expect((await upload(jane, original)).status).toBe(204);
    const stored = Buffer.from(await (await jane.request("/api/me/avatar")).arrayBuffer());
    expect(stored.includes("secret-place")).toBe(false);
    expect(await sharp(stored).metadata()).toMatchObject({ width: 128, height: 128 });
  });

  it("refuses what only looks like a JPEG, and huge dimensions", async () => {
    const jane = await signedIn();
    const fake = Buffer.concat([Buffer.from("ffd8ff", "hex"), Buffer.from("<script>")]);
    expect((await upload(jane, fake)).status).toBe(422);
    const huge = await picture(129).jpeg({ quality: 1 }).toBuffer();
    expect((await upload(jane, huge)).status).toBe(422);
  });

  it("fits even the hardest picture the screen can send", async () => {
    const jane = await signedIn();
    const noise = await sharp({
      create: {
        width: 128,
        height: 128,
        channels: 3,
        background: "black",
        noise: { type: "gaussian", mean: 128, sigma: 80 },
      },
    })
      .jpeg({ quality: 80 })
      .toBuffer();
    expect((await upload(jane, noise)).status).toBe(204);
  });

  it("stops after too many in a row", async () => {
    const jane = await signedIn();
    const small = await picture(10).jpeg().toBuffer();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await upload(jane, small)).status);
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
  });
});
