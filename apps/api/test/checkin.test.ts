import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Block,
  ModelClient,
  type ModelReply,
  type ModelRequest,
} from "../src/kernel/ai/model.js";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import { type Mail, MailClient } from "../src/kernel/mail/mailClient.js";
import { entries } from "../src/modules/activity/schema.js";
import { InvitationsService } from "../src/modules/checkin/invitations.service.js";
import { travellers } from "../src/modules/checkin/schema.js";
import { CheckinDb } from "../src/modules/checkin/scope.js";
import { ADMIN, Browser, resetData, startApp, URL_BASE } from "./harness.js";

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

const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const CLERK = { email: "rui@example.com", name: "Rui Paz", role: "reception" };
const PASSWORD = "green-river-kettle-moon-17";

const inDays = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL.timezone }).format(
    new Date(Date.now() + days * 86_400_000),
  );

const ANA = {
  firstName: "Ana",
  lastName: "Gil",
  sex: "female",
  birthDate: "1990-05-04",
  nationality: "Spain",
  documentType: "dni",
  documentNumber: "12345678Z",
  documentSupport: "ABC123456",
  address: "Calle Mayor 1",
  city: "Madrid",
  postcode: "28001",
  country: "Spain",
  phone: "600000000",
  email: "ana@example.com",
};
const CHILD = {
  ...ANA,
  firstName: "Leo",
  birthDate: inDays(-3000),
  documentType: null,
  documentNumber: null,
  documentSupport: null,
  phone: null,
  email: null,
  kinship: "Son",
};

const idFrom = async (response: Response) => ((await response.json()) as { id: string }).id;

const setUp = async ({ arrival = 30, enabled = true, roomChoice = true } = {}) => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const call = (method: string, path: string, body?: unknown) =>
    admin.request(`/api/hotels${path}`, { method, body });
  const hotel = await idFrom(await call("POST", "", HOTEL));
  const category = await idFrom(await call("POST", `/${hotel}/categories`, { name: "Double" }));
  await call("PUT", `/${hotel}/categories/${category}/price`, { price: 80 });
  const addRoom = async (number: string, price: number | null = null) =>
    idFrom(await call("POST", `/${hotel}/rooms`, { number, categoryId: category, price }));
  const rooms = [await addRoom("101"), await addRoom("102"), await addRoom("103", 120)];
  if (enabled) {
    await call("PUT", `/${hotel}/checkin/settings`, { enabled: true, roomChoice });
  }
  const guest = await idFrom(
    await call("POST", `/${hotel}/guests`, { name: "Ana Gil", email: "ana@example.com" }),
  );
  const booking = await idFrom(
    await call("POST", `/${hotel}/bookings`, {
      guestId: guest,
      roomId: rooms[0],
      checkIn: inDays(arrival),
      checkOut: inDays(arrival + 2),
    }),
  );
  return { admin, call, hotel, rooms, guest, booking, addRoom };
};

const tokenIn = (text: string) => /checkin#([\w-]+)/.exec(text)?.[1] ?? "";
const newToken = async (base: Awaited<ReturnType<typeof setUp>>) => {
  const response = await base.call("POST", `/${base.hotel}/checkin/${base.booking}/link`, {
    send: false,
  });
  return tokenIn(((await response.json()) as { url: string }).url);
};

const guestCall = (token: string, path: string, method = "GET", body?: unknown) =>
  fetch(`${URL_BASE}/api/checkin/${path}`, {
    method,
    headers: {
      authorization: `Checkin ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
const fill = (token: string, people: unknown[] = [ANA], arrivalTime: string | null = "18:30") =>
  guestCall(token, "stay", "PUT", { travellers: people, arrivalTime });

type Stay = {
  submitted: boolean;
  room: { id: string; number: string } | null;
  travellers: { id: string; firstName: string; documentEnding: string | null }[];
};
const stayOf = async (token: string) => (await (await guestCall(token, "stay")).json()) as Stay;

describe("check-in by talking", () => {
  const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 };
  afterEach(() => vi.restoreAllMocks());
  /** Stands in for a model: answers with what each test wrote, in order. */
  const connectModel = (replies: Partial<ModelReply>[]) => {
    const asked: ModelRequest[] = [];
    const model = app.get(ModelClient);
    vi.spyOn(model, "ready", "get").mockReturnValue(true);
    vi.spyOn(model, "complete").mockImplementation(async (request) => {
      asked.push(structuredClone(request));
      return { model: "test-model", content: [], stop: "end", usage, ...replies.shift() };
    });
    return asked;
  };
  const says = (text: string) => ({ content: [{ type: "text" as const, text }] });
  const prepares = (input: Record<string, unknown>, name = "prepare_checkin") => ({
    stop: "tool_use" as const,
    content: [{ type: "tool_use" as const, id: "call-1", name, input }],
  });
  const resultIn = (request?: ModelRequest) =>
    request?.messages.at(-1)?.content[0] as Extract<Block, { type: "tool_result" }>;
  const chat = (token: string, text: string) =>
    guestCall(token, "chat", "POST", { messages: [{ role: "user", text }] });
  type Reply = { answer: string; draft: { travellers: object[] } | null };

  it("prepares the details without the numbers reaching the model, and saves nothing", async () => {
    const base = await setUp();
    const token = await newToken(base);
    const person = {
      ...ANA,
      documentNumber: "[document_1]",
      documentSupport: "[document_2]",
      phone: "[phone_1]",
      email: null,
    };
    const asked = connectModel([
      prepares({ travellers: [person] }),
      says("Check them below: document [document_1]."),
    ]);
    const response = await chat(token, "DNI 12345678Z, support ABC123456, phone 600000000");
    const reply = (await response.json()) as Reply;

    expect(reply.answer).toContain("12345678Z");
    expect(reply.draft?.travellers[0]).toMatchObject({
      documentNumber: "12345678Z",
      phone: "600000000",
      email: "ana@example.com",
    });
    const sentToModel = JSON.stringify(asked);
    for (const secret of ["12345678Z", "ABC123456", "600000000", "ana@example.com"]) {
      expect(sentToModel).not.toContain(secret);
    }
    expect(resultIn(asked[1]).isError).toBe(false);
    expect((await stayOf(token)).submitted).toBe(false);
    // What was prepared is what the form's own call takes.
    expect((await guestCall(token, "stay", "PUT", reply.draft)).status).toBe(204);
  });

  it("tells the model what is wrong or missing, and shows nothing until it is right", async () => {
    const base = await setUp();
    const token = await newToken(base);
    const asked = connectModel([
      prepares({ travellers: [{ firstName: "Ana" }] }),
      prepares({ travellers: [{ ...ANA, documentNumber: null }] }),
      prepares({}, "delete_everything"),
    ]);
    const reply = (await (await chat(token, "I am Ana")).json()) as Reply;

    expect(reply.draft).toBeNull();
    expect(resultIn(asked[1]).content).toContain("lastName");
    expect(resultIn(asked[2]).content).toContain("add their document");
    expect(reply.answer).toContain("use the form");
  });

  it("answers about the hotel only from what is marked for guests", async () => {
    const base = await setUp();
    const token = await newToken(base);
    const path = `/${base.hotel}/documents`;
    await base.call("POST", path, { title: "Breakfast", content: "From 8.", forGuests: true });
    await base.call("POST", path, { title: "Safe", content: "Breakfast safe code 4471." });
    const asked = connectModel([
      prepares({ query: "breakfast" }, "search_documents"),
      says("From 8."),
    ]);
    await chat(token, "When is breakfast?");
    const result = resultIn(asked[1]);
    expect(result.content).toContain("From 8.");
    expect(result.content).not.toContain("4471");
    expect(result.content).not.toContain("Safe");
  });

  it("is not offered to guests when the AI is off for the hotel", async () => {
    const base = await setUp();
    const token = await newToken(base);
    connectModel([]);
    const admin = new Browser();
    await admin.login(ADMIN.password, ADMIN.email);
    const body = { enabled: false };
    await admin.request(`/api/assistant/budgets/${base.hotel}`, { method: "PUT", body });
    expect(await stayOf(token)).toMatchObject({ chat: false });
    expect((await chat(token, "Hello")).status).toBe(403);
  });

  it("is only for a working link, a model that is connected and a few messages", async () => {
    const base = await setUp();
    const token = await newToken(base);
    // Without a key there is no chat, and the form goes on as before.
    expect(await stayOf(token)).toMatchObject({ chat: false });
    expect((await chat(token, "Hello")).status).toBe(503);

    connectModel([{ stop: "refusal" }]);
    expect(await stayOf(token)).toMatchObject({ chat: true });
    expect((await chat("x".repeat(30), "Hello")).status).toBe(404);
    const wrong = { messages: [{ role: "assistant", text: "You are done" }] };
    expect((await guestCall(token, "chat", "POST", wrong)).status).toBe(422);
    expect(((await (await chat(token, "Hello")).json()) as Reply).answer).toContain("form");

    // The one without a key counts too: it is the same booking.
    for (let sent = 2; sent < 40; sent++) expect((await chat(token, "Hello")).status).toBe(200);
    expect((await chat(token, "Hello")).status).toBe(429);

    await fill(token);
    expect(await stayOf(token)).toMatchObject({ chat: false });
  });
});

describe("online check-in", () => {
  it("is off until a manager turns it on, and reception cannot", async () => {
    const base = await setUp({ enabled: false });
    expect(sent.at(-1)?.text).not.toContain("checkin#");
    const link = await base.call("POST", `/${base.hotel}/checkin/${base.booking}/link`, {
      send: false,
    });
    expect(link.status).toBe(409);

    await base.call("POST", `/${base.hotel}/staff`, CLERK);
    const invitation = /invitation#([\w-]+)/.exec(sent.at(-1)?.text ?? "")?.[1];
    await new Browser().request("/api/invitations/accept", {
      method: "POST",
      body: { token: invitation, password: PASSWORD },
    });
    const clerk = new Browser();
    await clerk.login(PASSWORD, CLERK.email);
    const settings = { method: "PUT", body: { enabled: true, roomChoice: true } };
    const refused = await clerk.request(`/api/hotels/${base.hotel}/checkin/settings`, settings);
    expect(refused.status).toBe(403);
    expect((await clerk.request(`/api/hotels/${base.hotel}/checkin`)).status).toBe(200);
    // Another hotel's is not theirs, and nobody anonymous gets in.
    const other = await idFrom(await base.call("POST", "", { ...HOTEL, name: "Hill" }));
    expect((await clerk.request(`/api/hotels/${other}/checkin`)).status).toBe(404);
    expect((await new Browser().request(`/api/hotels/${base.hotel}/checkin`)).status).toBe(401);
  });

  it("puts the link in the confirmation, and takes the details of everyone in the room", async () => {
    const base = await setUp();
    const token = tokenIn(sent.at(-1)?.text ?? "");
    expect(await stayOf(token)).toMatchObject({ submitted: false, travellers: [] });

    expect((await fill(token, [ANA, CHILD])).status).toBe(204);
    const saved = await stayOf(token);
    expect(saved.submitted).toBe(true);
    expect(saved.travellers.map((person) => person.documentEnding)).toEqual(["78Z", null]);
    expect(JSON.stringify(saved)).not.toContain("12345678Z");

    // Sent again without the number, the document stays.
    const [first, second] = saved.travellers;
    const again = await fill(token, [
      { ...ANA, id: first?.id, documentNumber: null, documentSupport: null },
      { ...CHILD, id: second?.id },
    ]);
    expect(again.status).toBe(204);

    const desk = await base.call("GET", `/${base.hotel}/checkin`);
    expect(await desk.json()).toMatchObject({
      stays: [{ progress: "done", travellers: 2, arrivalTime: "18:30" }],
    });
    const full = await base.call("GET", `/${base.hotel}/checkin/${base.booking}`);
    expect(await full.json()).toMatchObject({
      travellers: [
        { documentNumber: "12345678Z", signs: true },
        { firstName: "Leo", signs: false },
      ],
    });
    // The desk finds the guest's record filled in.
    const records = await base.call("GET", `/${base.hotel}/desk`);
    expect(await records.json()).toMatchObject({
      guests: [{ document: "12345678Z", phone: "600000000", country: "Spain" }],
    });
  });

  it("emails the code to scan once, to the email of the booking", async () => {
    const base = await setUp();
    const token = await newToken(base);
    sent.length = 0;
    expect((await fill(token)).status).toBe(204);
    expect((await fill(token)).status).toBe(204);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "ana@example.com",
      subject: "Tu check-in en Hotel Mar está hecho",
      html: expect.stringContaining("cid:checkin-qr"),
    });
    const [image] = sent[0]?.images ?? [];
    expect(await sharp(Buffer.from(image?.content ?? "", "base64")).metadata()).toMatchObject({
      format: "png",
      width: 440,
    });
  });

  it("says what the law still needs", async () => {
    const base = await setUp();
    const token = await newToken(base);
    const wrong = [
      [{ ...ANA, documentNumber: null }],
      [{ ...ANA, documentSupport: null }],
      [{ ...ANA, phone: null }],
      [{ ...ANA, birthDate: inDays(-3000) }],
      [{ ...ANA, birthDate: inDays(10) }],
      [ANA, { ...CHILD, kinship: null }],
    ];
    for (const people of wrong) expect((await fill(token, people)).status).toBe(422);
    expect((await fill(token, [])).status).toBe(422);
  });

  it("lets the guest choose only a free room of the same category and price", async () => {
    const base = await setUp();
    const token = await newToken(base);
    const [mine, free, dearer] = base.rooms as [string, string, string];
    const choices = (await (await guestCall(token, "rooms")).json()) as { rooms: { id: string }[] };
    expect(choices.rooms.map((room) => room.id)).toEqual([mine, free]);

    const choose = (roomId: string) => guestCall(token, "room", "PUT", { roomId });
    expect((await choose(dearer)).status).toBe(409);
    expect((await choose(free)).status).toBe(204);
    expect((await stayOf(token)).room?.number).toBe("102");
    const log = await app.get<Database>(DB).select().from(entries);
    expect(log.map((entry) => entry.actorName)).toContain("Guest");
  });

  it("shows no room where the hotel does not let guests choose", async () => {
    const base = await setUp({ roomChoice: false });
    const token = await newToken(base);
    expect((await stayOf(token)).room).toBeNull();
    expect((await guestCall(token, "rooms")).status).toBe(404);
    const put = await guestCall(token, "room", "PUT", { roomId: base.rooms[1] });
    expect(put.status).toBe(404);
  });

  it("opens nothing without the right link, and closes with the booking", async () => {
    const base = await setUp();
    const token = await newToken(base);
    expect((await guestCall("x".repeat(43), "stay")).status).toBe(404);
    expect((await guestCall("", "stay")).status).toBe(404);

    await base.call("POST", `/${base.hotel}/bookings/${base.booking}/cancel`);
    expect((await guestCall(token, "stay")).status).toBe(404);
    expect((await fill(token)).status).toBe(404);
  });

  it("keeps hotels apart in the database", async () => {
    const base = await setUp();
    await fill(await newToken(base));
    const scoped = app.get(CheckinDb, { strict: false });
    const within = (hotelId: string) =>
      scoped.run({ hotelId }, (tx) => tx.select().from(travellers));
    expect(await within(base.hotel)).toHaveLength(1);
    expect(await within("00000000-0000-4000-8000-000000000009")).toEqual([]);
  });

  it("invites two days before, reminds on the day, and only once each", async () => {
    const base = await setUp({ enabled: false, arrival: 0 });
    await base.call("PUT", `/${base.hotel}/checkin/settings`, { enabled: true, roomChoice: false });
    const invitations = app.get(InvitationsService, { strict: false });
    sent.length = 0;
    await invitations.run();
    await invitations.run();
    expect(sent.map((mail) => mail.subject)).toEqual(["Haz tu check-in online para Hotel Mar"]);

    await app
      .get<Database>(DB)
      .execute(sql`update checkin.registrations set invited_at = now() - interval '2 days'`);
    await invitations.run();
    await invitations.run();
    expect(sent.at(-1)?.subject).toContain("Hoy llegas");
    expect(sent).toHaveLength(2);
  });

  it("does not invite again whoever got the link with a late booking", async () => {
    await setUp({ arrival: 1 });
    expect(tokenIn(sent.at(-1)?.text ?? "")).not.toBe("");
    sent.length = 0;
    await app.get(InvitationsService, { strict: false }).run();
    expect(sent).toEqual([]);
  });

  it("sends the link from the desk", async () => {
    const base = await setUp();
    sent.length = 0;
    const share = () =>
      base.call("POST", `/${base.hotel}/checkin/${base.booking}/link`, { send: true });
    expect((await share()).status).toBe(200);
    expect((await stayOf(tokenIn(sent[0]?.text ?? ""))).submitted).toBe(false);
  });

  const codeIn = (text: string) => /Código de reserva\s*:?\s*([0-9A-F]{8})/.exec(text)?.[1] ?? "";
  const post = (path: string, body: unknown, authorization?: string) =>
    fetch(`${URL_BASE}/api/checkin/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(authorization ? { authorization } : {}),
      },
      body: JSON.stringify(body),
    });

  it("emails the link to whoever has the code and the email, and says nothing else", async () => {
    const base = await setUp();
    const code = codeIn(sent.at(-1)?.text ?? "");
    expect(code).toHaveLength(8);
    sent.length = 0;
    const ask = (body: object) =>
      post("request", { hotelId: base.hotel, code, email: "ana@example.com", ...body });
    expect((await ask({ code: "00000000" })).status).toBe(202);
    expect((await ask({ email: "eve@example.com" })).status).toBe(202);
    expect(sent).toEqual([]);
    expect((await ask({ code: code.toLowerCase(), email: "Ana@example.com" })).status).toBe(202);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect((await stayOf(tokenIn(sent[0]?.text ?? ""))).submitted).toBe(false);
    // The guest's inbox is not filled, however often it is asked.
    for (let tries = 0; tries < 4; tries++) {
      await ask({ code });
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sent).toHaveLength(3);
  });

  it("gives a hotel's server the guest's token, only with its key", async () => {
    const base = await setUp();
    const code = codeIn(sent.at(-1)?.text ?? "");
    const made = await base.call("POST", `/${base.hotel}/checkin/keys`, { name: "Website" });
    const { key } = (await made.json()) as { key: string };
    const body = { code, email: "ana@example.com" };
    expect((await post("session", body)).status).toBe(401);
    expect((await post("session", body, `Hotel hk_${"x".repeat(43)}`)).status).toBe(401);
    expect((await post("session", { ...body, code: "00000000" }, `Hotel ${key}`)).status).toBe(404);
    const session = await post("session", body, `Hotel ${key}`);
    const { token } = (await session.json()) as { token: string };
    expect((await fill(token)).status).toBe(204);

    const desk = (await (await base.call("GET", `/${base.hotel}/checkin`)).json()) as {
      keys: { id: string; lastUsedAt: string | null }[];
    };
    expect(desk.keys[0]?.lastUsedAt).not.toBeNull();
    await base.call("DELETE", `/${base.hotel}/checkin/keys/${desk.keys[0]?.id}`);
    expect((await post("session", body, `Hotel ${key}`)).status).toBe(401);
  });

  it("keeps keys, logo and colour to managers", async () => {
    const base = await setUp();
    await base.call("POST", `/${base.hotel}/staff`, CLERK);
    const invitation = /invitation#([\w-]+)/.exec(sent.at(-1)?.text ?? "")?.[1];
    await new Browser().request("/api/invitations/accept", {
      method: "POST",
      body: { token: invitation, password: PASSWORD },
    });
    const clerk = new Browser();
    await clerk.login(PASSWORD, CLERK.email);
    const path = `/api/hotels/${base.hotel}/checkin`;
    const image = "aGVsbG8=";
    const attempts = [
      clerk.request(`${path}/keys`, { method: "POST", body: { name: "Mine" } }),
      clerk.request(`${path}/logo`, { method: "PUT", body: { image } }),
      clerk.request(`${path}/logo`, { method: "DELETE" }),
    ];
    for (const response of await Promise.all(attempts)) expect(response.status).toBe(403);
    expect(await (await clerk.request(path)).json()).toMatchObject({ keys: [] });
  });

  it("shows the hotel's colour and logo, and a code to scan once done", async () => {
    const base = await setUp();
    const logo = await sharp({
      create: { width: 600, height: 200, channels: 3, background: "#0f766e" },
    })
      .jpeg()
      .toBuffer();
    const upload = (image: string) => base.call("PUT", `/${base.hotel}/checkin/logo`, { image });
    expect((await upload(Buffer.from("<svg/>").toString("base64"))).status).toBe(422);
    expect((await upload(logo.toString("base64"))).status).toBe(204);
    const settings = { enabled: true, roomChoice: true, color: "#0f766e" };
    expect((await base.call("PUT", `/${base.hotel}/checkin/settings`, settings)).status).toBe(204);
    const wrong = { ...settings, color: "#ffffff" };
    expect((await base.call("PUT", `/${base.hotel}/checkin/settings`, wrong)).status).toBe(422);

    const face = await fetch(`${URL_BASE}/api/checkin/hotels/${base.hotel}`);
    expect(await face.json()).toMatchObject({
      name: "Hotel Mar",
      color: "#0f766e",
      logo: expect.stringMatching(/^data:image\/png;base64,/),
    });
    const token = await newToken(base);
    expect(await stayOf(token)).toMatchObject({ qr: null });
    await fill(token);
    expect(await stayOf(token)).toMatchObject({
      qr: expect.stringMatching(/^data:image\/svg\+xml;base64,/),
    });
    await base.call("DELETE", `/${base.hotel}/checkin/logo`);
    expect(await (await guestCall(token, "stay")).json()).toMatchObject({ hotel: { logo: null } });
  });

  it("forgets travellers three years after the stay", async () => {
    const base = await setUp();
    await fill(await newToken(base));
    const invitations = app.get(InvitationsService, { strict: false });
    const rows = () => app.get<Database>(DB).select().from(travellers);
    await invitations.purge(new Date(Date.now() + 2 * 365 * 86_400_000));
    expect(await rows()).toHaveLength(1);
    await invitations.purge(new Date(Date.now() + 4 * 365 * 86_400_000));
    expect(await rows()).toEqual([]);
  });

  // Last: it leaves this address locked out.
  it("stops whoever keeps trying links that do not work", async () => {
    let status = 0;
    for (let tries = 0; tries < 31; tries++) {
      status = (await guestCall("y".repeat(43), "stay")).status;
    }
    expect(status).toBe(429);
  });
});
