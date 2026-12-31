import { HttpException, type INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Mail, MailClient } from "../src/kernel/mail/mailClient.js";
import { ADMIN, authorize, Browser, resetData, startApp, URL_BASE } from "./harness.js";

let app: INestApplication;
let sent: Mail[];

beforeAll(async () => {
  app = await startApp();
});
beforeEach(async () => {
  await resetData(app);
  sent = [];
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
    sent.push(mail);
    return {};
  });
});
afterAll(() => app.close());

const PASSWORD = "green-river-kettle-moon-17";
const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "eur" };
const MANAGER = { email: "mara@example.com", name: "Mara Soto", role: "manager" };
const CLERK = { email: "rui@example.com", name: "Rui Paz", role: "reception" };

type Team = {
  name: string;
  canManage: boolean;
  role: string | null;
  team: { userId?: string; id: string; email: string; role: string; invited: boolean }[];
};

const json = async <T>(response: Response) => (await response.json()) as T;
const signedIn = async (email = ADMIN.email, password = ADMIN.password) => {
  const browser = new Browser();
  expect((await browser.login(password, email)).status).toBe(200);
  return browser;
};
const post = (browser: Browser, path: string, body?: unknown) =>
  browser.request(path, { method: "POST", body });
const createHotel = async (admin: Browser, name = HOTEL.name) =>
  (await json<{ id: string }>(await post(admin, "/api/hotels", { ...HOTEL, name }))).id;
const invite = (browser: Browser, hotel: string, person: object) =>
  post(browser, `/api/hotels/${hotel}/staff`, person);
const show = async (browser: Browser, hotel: string) =>
  json<Team>(await browser.request(`/api/hotels/${hotel}`));
const linkIn = (mail: Mail | undefined) => /invitation#([\w-]+)/.exec(mail?.text ?? "")?.[1] ?? "";
/** Chooses the password from the last mail and signs in. */
const join = async (email: string) => {
  const token = linkIn(sent.at(-1));
  const accept = await post(new Browser(), "/api/invitations/accept", {
    token,
    password: PASSWORD,
  });
  expect(accept.status).toBe(204);
  return signedIn(email, PASSWORD);
};
/** A hotel with a manager and a receptionist who have joined. */
const staffed = async () => {
  const admin = await signedIn();
  const hotel = await createHotel(admin);
  await invite(admin, hotel, MANAGER);
  const manager = await join(MANAGER.email);
  await invite(manager, hotel, CLERK);
  const clerk = await join(CLERK.email);
  return { admin, manager, clerk, hotel };
};
const idOf = async (browser: Browser, hotel: string, email: string) =>
  (await show(browser, hotel)).team.find((person) => person.email === email)?.id ?? "";

describe("creating a hotel", () => {
  it("is for administrators, with real time zones and currencies", async () => {
    const { manager } = await staffed();
    expect((await post(manager, "/api/hotels", HOTEL)).status).toBe(403);
    const admin = await signedIn();
    for (const wrong of [{ timezone: "Mars/Base" }, { currency: "XYZ" }, { name: "a\u0007" }]) {
      expect((await post(admin, "/api/hotels", { ...HOTEL, ...wrong })).status).toBe(422);
    }
    const listed = await json<{ name: string; currency: string; role: string | null }[]>(
      await admin.request("/api/hotels"),
    );
    expect(listed).toMatchObject([{ name: HOTEL.name, currency: "EUR", role: null }]);
  });
});

describe("the wall between hotels", () => {
  it("shows each person only their own", async () => {
    const { admin, manager, clerk, hotel } = await staffed();
    const other = await createHotel(admin, "Hotel Sol");
    for (const browser of [manager, clerk]) {
      const names = await json<{ name: string }[]>(await browser.request("/api/hotels"));
      expect(names.map((item) => item.name)).toEqual([HOTEL.name]);
      expect((await browser.request(`/api/hotels/${other}`)).status).toBe(404);
      expect((await invite(browser, other, CLERK)).status).toBe(404);
      const change = await browser.request(`/api/hotels/${other}`, {
        method: "PATCH",
        body: HOTEL,
      });
      expect(change.status).toBe(404);
    }
    // Someone who belongs to the other one cannot be removed through this one.
    await invite(admin, other, { ...MANAGER, email: "otto@example.com" });
    const otto = await idOf(admin, other, "otto@example.com");
    const gone = await manager.request(`/api/hotels/${hotel}/staff/${otto}`, { method: "DELETE" });
    expect(gone.status).toBe(404);
  });

  it("keeps the settings and the team from reception", async () => {
    const { clerk, manager, hotel } = await staffed();
    expect((await clerk.request(`/api/hotels/${hotel}`)).status).toBe(403);
    expect((await invite(clerk, hotel, { ...CLERK, email: "x@example.com" })).status).toBe(403);
    const patch = { method: "PATCH", body: { ...HOTEL, name: "Hotel Mar Azul" } };
    expect((await clerk.request(`/api/hotels/${hotel}`, patch)).status).toBe(403);
    expect((await manager.request(`/api/hotels/${hotel}`, patch)).status).toBe(204);
    expect((await show(manager, hotel)).name).toBe("Hotel Mar Azul");
  });

  it("shows a manager everything done in their hotel, and reception only their own", async () => {
    const { clerk, manager, hotel } = await staffed();
    const guest = { name: "Ana Gil", email: "ana@example.com" };
    const added = await clerk.request(`/api/hotels/${hotel}/guests`, {
      method: "POST",
      body: guest,
    });
    expect(added.status).toBe(201);
    type Entry = { action: string; actorName: string };
    const log = async (browser: Browser) => json<Entry[]>(await browser.request("/api/activity"));
    expect((await log(manager)).map((entry) => entry.action)).toEqual(
      expect.arrayContaining(["guest.created", "staff.invited", "hotel.created"]),
    );
    const own = await log(clerk);
    expect(own.map((entry) => entry.action)).toContain("guest.created");
    expect(own.every((entry) => entry.actorName === CLERK.name)).toBe(true);
  });
});

describe("the team", () => {
  it("gives the link to administrators only", async () => {
    const admin = await signedIn();
    const hotel = await createHotel(admin);
    const byAdmin = await json<{ url?: string }>(await invite(admin, hotel, MANAGER));
    expect(byAdmin.url).toContain("/invitation#");
    const manager = await join(MANAGER.email);
    const byManager = await json<{ url?: string }>(await invite(manager, hotel, CLERK));
    expect(byManager.url).toBeUndefined();
    expect(sent.at(-1)?.to).toBe(CLERK.email);
  });

  it("adds someone who already has an account, once", async () => {
    const { admin } = await staffed();
    const other = await createHotel(admin, "Hotel Sol");
    const added = await json<{ url?: string }>(await invite(admin, other, CLERK));
    expect(added.url).toBeUndefined();
    expect(sent.at(-1)?.subject).toContain("You were added");
    // The email leads to a page to choose a password; whoever invited never sees that link.
    const token = /reset#([\w-]+)/.exec(sent.at(-1)?.text ?? "")?.[1];
    expect(token).toBeDefined();
    const chosen = await new Browser().request("/api/password/reset", {
      method: "POST",
      body: { token, password: "silver-anchor-maple-cloud-58" },
    });
    expect(chosen.ok).toBe(true);
    await signedIn(CLERK.email, "silver-anchor-maple-cloud-58");
    expect((await invite(admin, other, CLERK)).status).toBe(409);
    const clerk = await signedIn(CLERK.email, "silver-anchor-maple-cloud-58");
    expect(await json<unknown[]>(await clerk.request("/api/hotels"))).toHaveLength(2);
  });

  it("sends a new link to someone pending", async () => {
    const admin = await signedIn();
    const hotel = await createHotel(admin);
    await invite(admin, hotel, MANAGER);
    const old = linkIn(sent.at(-1));
    const id = await idOf(admin, hotel, MANAGER.email);
    const resend = () => post(admin, `/api/hotels/${hotel}/staff/${id}/resend`);
    expect((await resend()).status).toBe(200);
    const accept = (token: string) =>
      post(new Browser(), "/api/invitations/accept", { token, password: PASSWORD });
    expect((await accept(old)).status).toBe(410);
    expect((await accept(linkIn(sent.at(-1)))).status).toBe(204);
    expect((await resend()).status).toBe(404);
    const log = await json<{ action: string }[]>(await admin.request("/api/activity/all"));
    expect(log.map((entry) => entry.action)).toContain("staff.invitationSent");
  });

  it("tells who has not joined yet", async () => {
    const admin = await signedIn();
    const hotel = await createHotel(admin);
    await invite(admin, hotel, MANAGER);
    expect((await show(admin, hotel)).team).toMatchObject([{ invited: true }]);
    await join(MANAGER.email);
    expect((await show(admin, hotel)).team).toMatchObject([{ invited: false }]);
  });

  it("removes people at once, and frees the email of who never joined", async () => {
    const { manager, clerk, hotel } = await staffed();
    const self = await idOf(manager, hotel, MANAGER.email);
    const remove = (id: string) =>
      manager.request(`/api/hotels/${hotel}/staff/${id}`, { method: "DELETE" });
    expect((await remove(self)).status).toBe(409);
    expect((await remove(await idOf(manager, hotel, CLERK.email))).status).toBe(204);
    expect((await clerk.request(`/api/hotels/${hotel}`)).status).toBe(404);
    // They had joined: the account stays.
    await signedIn(CLERK.email, PASSWORD);

    const pending = { ...CLERK, email: "new@example.com" };
    await invite(manager, hotel, pending);
    await remove(await idOf(manager, hotel, pending.email));
    await invite(manager, hotel, pending);
    expect(sent.at(-1)?.subject).toContain("Your invitation");
  });

  it("forgets a removed administrator", async () => {
    const { admin, hotel } = await staffed();
    await post(admin, "/api/admins", {
      email: "ada@example.com",
      name: "Ada",
      password: ADMIN.password,
    });
    const adaId = (
      await json<{ id: string; email: string }[]>(await admin.request("/api/admins"))
    ).find((person) => person.email === "ada@example.com")?.id;
    await invite(admin, hotel, { email: "ada@example.com", name: "Ada", role: "manager" });
    expect((await show(admin, hotel)).team).toHaveLength(3);
    await admin.request(`/api/admins/${adaId}/invitation`, { method: "DELETE" });
    expect((await show(admin, hotel)).team).toHaveLength(2);
  });
});

describe("invitations of staff and of administrators stay apart", () => {
  it("does not let the administrator actions touch a pending staff member", async () => {
    const admin = await signedIn();
    const hotel = await createHotel(admin);
    await invite(admin, hotel, MANAGER);
    const id = await idOf(admin, hotel, MANAGER.email);
    const token = linkIn(sent.at(-1));
    expect((await post(admin, `/api/admins/${id}/invitation/resend`)).status).toBe(404);
    expect((await post(admin, "/api/invitations/send", { token })).status).toBe(410);
    const cancel = await admin.request(`/api/admins/${id}/invitation`, { method: "DELETE" });
    expect(cancel.status).toBe(404);
    expect((await show(admin, hotel)).team).toHaveLength(1);
  });

  it("logs that staff joined, not an administrator", async () => {
    const { admin } = await staffed();
    const log = await json<{ action: string }[]>(await admin.request("/api/activity/all"));
    expect(log.map((entry) => entry.action)).toContain("staff.joined");
    expect(log.map((entry) => entry.action)).not.toContain("admin.joined");
  });

  it("keeps the person on the team when the mail fails", async () => {
    const admin = await signedIn();
    const hotel = await createHotel(admin);
    vi.spyOn(app.get(MailClient), "send").mockRejectedValueOnce(
      new HttpException({ code: "mailFailed", message: "no" }, 502),
    );
    const response = await invite(admin, hotel, MANAGER);
    expect(response.status).toBe(502);
    expect((await json<{ message: string }>(response)).message).toContain("Use Resend");
    expect((await show(admin, hotel)).team).toHaveLength(1);
  });
});

describe("assistants and terminals", () => {
  const mcp = async (token: string, name: string, args: object) => {
    const response = await fetch(`${URL_BASE}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const body = await json<{ result: { content: { text: string }[]; isError: boolean } }>(
      response,
    );
    return { text: body.result.content[0]?.text ?? "", isError: body.result.isError };
  };

  it("proposes an invitation that only a person can confirm", async () => {
    const { manager, hotel } = await staffed();
    const { access_token } = await authorize(manager, "mcp");
    expect((await mcp(access_token, "list_hotels", {})).text).toContain(HOTEL.name);
    const person = { hotelId: hotel, email: "ai@example.com", name: "Ivy Ray", role: "reception" };
    const before = sent.length;
    expect((await mcp(access_token, "invite_staff", person)).text).toContain("Confirm it at");
    expect(sent).toHaveLength(before);
    const [proposal] = await json<{ id: string }[]>(await manager.request("/api/proposals"));
    expect((await post(manager, `/api/proposals/${proposal?.id}/confirm`)).status).toBeLessThan(
      300,
    );
    expect(sent.at(-1)?.to).toBe("ai@example.com");
    expect((await show(manager, hotel)).team).toHaveLength(3);
  });

  it("does not let reception propose", async () => {
    const { clerk, hotel } = await staffed();
    const { access_token } = await authorize(clerk, "mcp");
    const result = await mcp(access_token, "invite_staff", { hotelId: hotel, ...CLERK });
    expect(result).toMatchObject({ isError: true });
  });

  it("never hands the invitation link to a terminal", async () => {
    const admin = await signedIn();
    const hotel = await createHotel(admin);
    const jane = (await json<{ id: string }>(await admin.request("/api/me"))).id;
    await invite(admin, hotel, { email: ADMIN.email, name: "Jane", role: "manager" });
    expect(await idOf(admin, hotel, ADMIN.email)).toBe(jane);
    const { access_token } = await authorize(admin, "api");
    const response = await fetch(`${URL_BASE}/api/hotels/${hotel}/staff`, {
      method: "POST",
      headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
      body: JSON.stringify(CLERK),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).not.toHaveProperty("url");
  });

  it("gives a terminal only the hotels its user belongs to", async () => {
    const { admin, hotel } = await staffed();
    const { access_token } = await authorize(admin, "api");
    const get = (path: string) =>
      fetch(`${URL_BASE}${path}`, { headers: { authorization: `Bearer ${access_token}` } });
    expect(await json<unknown[]>(await get("/api/hotels"))).toEqual([]);
    expect((await get(`/api/hotels/${hotel}`)).status).toBe(404);
  });
});
