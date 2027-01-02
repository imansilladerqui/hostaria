import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  type Block,
  ModelClient,
  type ModelReply,
  type ModelRequest,
} from "../src/kernel/ai/model.js";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import type { User } from "../src/kernel/http/actor.js";
import { type Mail, MailClient } from "../src/kernel/mail/mailClient.js";
import { McpRegistry, mcpText } from "../src/kernel/mcp/registry.js";
import { proposals } from "../src/modules/activity/schema.js";
import { ConversationsService } from "../src/modules/assistant/conversations.service.js";
import { usage } from "../src/modules/assistant/schema.js";
import { StaysService } from "../src/modules/hotels/index.js";
import { ADMIN, Browser, resetData, startApp } from "./harness.js";

const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const USED = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 80, cacheWriteTokens: 0 };

let app: INestApplication;
let sent: Mail[];
/** What the model was asked, copied: the service keeps adding to the same list. */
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
    sent.push(mail);
    return {};
  });
});
afterAll(() => app.close());

/** Stands in for a model: answers with what each test wrote, in order. */
const connectModel = () => {
  const model = app.get(ModelClient);
  vi.spyOn(model, "ready", "get").mockReturnValue(true);
  vi.spyOn(model, "complete").mockImplementation(async (request) => {
    asked.push(structuredClone(request));
    return { model: "test-model", content: [], stop: "end", usage: USED, ...replies.shift() };
  });
};

const says = (text: string) => ({ content: [{ type: "text" as const, text }] });
const calls = (name: string, input: Record<string, unknown> = {}) => ({
  stop: "tool_use" as const,
  content: [{ type: "tool_use" as const, id: "call-1", name, input }],
});
const lastResult = () =>
  asked.at(-1)?.messages.at(-1)?.content[0] as Extract<Block, { type: "tool_result" }>;

const idFrom = async (response: Response) => ((await response.json()) as { id: string }).id;

const inDays = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL.timezone }).format(
    new Date(Date.now() + days * 86_400_000),
  );

type Pending = { id: string; kind: string; clientName: string; payload: object };
const pendingOf = async (who: Browser) =>
  (await (await who.request("/api/proposals")).json()) as Pending[];
const deskOf = async (who: Browser, hotel: string) =>
  (await (await who.request(`/api/hotels/${hotel}/desk`)).json()) as {
    bookings: { id: string; status: string }[];
    guests: object[];
  };
const stayOf = async (who: Browser, hotel: string) =>
  (await deskOf(who, hotel)).bookings[0]?.id as string;

const setUp = async ({ arrival = 3 } = {}) => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const call = (method: string, path: string, body?: unknown) =>
    admin.request(`/api/hotels${path}`, { method, body });
  const hotel = await idFrom(await call("POST", "", HOTEL));
  const other = await idFrom(await call("POST", "", { ...HOTEL, name: "Hotel Sol" }));
  const category = await idFrom(await call("POST", `/${hotel}/categories`, { name: "Double" }));
  await call("PUT", `/${hotel}/categories/${category}/price`, { price: 80 });
  const rooms = [];
  for (const number of ["101", "102"]) {
    rooms.push(
      await idFrom(
        await call("POST", `/${hotel}/rooms`, { number, categoryId: category, price: null }),
      ),
    );
  }
  const guest = await idFrom(
    await call("POST", `/${hotel}/guests`, { name: "Ana Gil", email: "ana@example.com" }),
  );
  await idFrom(
    await call("POST", `/${hotel}/bookings`, {
      guestId: guest,
      roomId: rooms[0],
      checkIn: inDays(arrival),
      checkOut: inDays(arrival + 2),
    }),
  );
  const person = async (email: string, name: string) => {
    await call("POST", `/${hotel}/staff`, { email, name, role: "reception" });
    const mail = sent.findLast((each) => each.to === email);
    const token = /invitation#([\w-]+)/.exec(mail?.text ?? "")?.[1];
    const password = "green-river-kettle-moon-17";
    await new Browser().request("/api/invitations/accept", {
      method: "POST",
      body: { token, password },
    });
    const browser = new Browser();
    await browser.login(password, email);
    return browser;
  };
  const chat = (who: Browser, path = "", hotelId = hotel) =>
    who.request(`/api/hotels/${hotelId}/assistant${path}`);
  const ask = (who: Browser, text: string, conversationId?: string, hotelId = hotel) =>
    who.request(`/api/hotels/${hotelId}/assistant/messages`, {
      method: "POST",
      body: { text, conversationId },
    });
  return { admin, hotel, other, person, chat, ask };
};

type Answer = { conversationId: string; answer: string };

describe("assistant", () => {
  it("says it is not set up while no model is connected", async () => {
    const { admin, chat, ask } = await setUp();
    expect(await (await chat(admin)).json()).toMatchObject({ ready: false, conversations: [] });
    const refused = await ask(admin, "Who arrives today?");
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({ code: "assistantNotSetUp" });
    // Nothing is kept of a question that got no answer.
    expect(await (await chat(admin)).json()).toMatchObject({ conversations: [] });
  });

  it("looks things up in one hotel, keeps the conversation and counts the tokens", async () => {
    const { hotel, other, person, chat, ask } = await setUp();
    connectModel();
    const clerk = await person("rui@example.com", "Rui Paz");
    // The model tries to reach another hotel: the one in the address wins.
    replies = [
      calls("find_bookings", { hotelId: other, from: inDays(0), to: inDays(30) }),
      says("[name_1] arrives."),
    ];
    const first = (await (await ask(clerk, "Who is coming?")).json()) as Answer;
    expect(first.answer).toBe("Ana Gil arrives.");

    const [request] = asked;
    const names = request?.tools.map((tool) => tool.name).sort();
    // Tools that look, and tools that only propose; none names the hotel.
    expect(names).toEqual([
      "add_records",
      "find_bookings",
      "find_free_rooms",
      "invite_staff",
      "list_rooms",
      "online_checkin_status",
      "open_booking_form",
      "open_checkin_form",
      "open_memory_form",
      "search_documents",
      "send_checkin_link",
      "set_category_price",
    ]);
    expect(JSON.stringify(request?.tools)).not.toContain("hotelId");
    expect(request?.system.context).toContain("Hotel Mar");
    const result = lastResult();
    expect(result.isError).toBe(false);
    // No guest's name leaves: the model gets a label.
    expect(result.content).toContain("[name_1]");
    expect(JSON.stringify(asked)).not.toContain("Ana Gil");
    expect(result.content).not.toContain("ana@example.com");

    replies = [says("Room 101.")];
    await ask(clerk, "Which room?", first.conversationId);
    expect(asked.at(-1)?.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    const kept = await (await chat(clerk, `/conversations/${first.conversationId}`)).json();
    expect(kept).toHaveLength(4);
    expect(await (await chat(clerk)).json()).toMatchObject({
      ready: true,
      conversations: [{ id: first.conversationId, title: "Who is coming?" }],
    });

    const counted = await app.get<Database>(DB).select().from(usage);
    expect(counted).toHaveLength(3);
    expect(counted[0]).toMatchObject({ hotelId: hotel, model: "test-model", ...USED });
    expect(counted.map((each) => each.toolCalls).sort()).toEqual([0, 0, 1]);
  });

  it("respects the person's role and never reaches a hotel that is not theirs", async () => {
    const { other, person, chat, ask } = await setUp();
    connectModel();
    const clerk = await person("rui@example.com", "Rui Paz");
    // Prices and rooms are for managers, whoever asks.
    replies = [calls("list_rooms"), says("I can't see that.")];
    await ask(clerk, "What does each category cost?");
    expect(lastResult().isError).toBe(true);

    expect((await chat(clerk, "", other)).status).toBe(404);
    expect((await ask(clerk, "And there?", undefined, other)).status).toBe(404);
    expect((await chat(new Browser())).status).toBe(401);
  });

  it("keeps each person's conversations to themselves", async () => {
    const { admin, person, chat, ask } = await setUp();
    connectModel();
    const clerk = await person("rui@example.com", "Rui Paz");
    replies = [says("Yes.")];
    const { conversationId } = (await (await ask(clerk, "Hello")).json()) as Answer;
    const path = `/conversations/${conversationId}`;

    expect((await chat(admin, path)).status).toBe(404);
    expect((await ask(admin, "And me?", conversationId)).status).toBe(404);
    const hotelOf = (await (await chat(clerk)).json()) as { name: string };
    expect(hotelOf.name).toBe("Hotel Mar");

    // The database holds it too: without naming a person, the module's role sees nothing.
    const rows = await app.get<Database>(DB).transaction(async (tx) => {
      await tx.execute(sql`set local role hostaria_assistant`);
      return tx.execute(sql`select * from assistant.messages`);
    });
    expect(rows.rows).toEqual([]);
  });

  it("deletes a conversation, on request or when it is old, keeping what it cost", async () => {
    const { admin, hotel, chat, ask } = await setUp();
    connectModel();
    replies = [says("One."), says("Two.")];
    const first = (await (await ask(admin, "First")).json()) as Answer;
    await ask(admin, "Second");
    const gone = await admin.request(
      `/api/hotels/${hotel}/assistant/conversations/${first.conversationId}`,
      { method: "DELETE" },
    );
    expect(gone.status).toBe(204);

    const conversations = app.get(ConversationsService);
    await conversations.purge();
    expect(
      ((await (await chat(admin)).json()) as { conversations: [] }).conversations,
    ).toHaveLength(1);
    await conversations.purge(new Date(Date.now() + 91 * 86_400_000));
    expect(await (await chat(admin)).json()).toMatchObject({ conversations: [] });
    expect(await app.get<Database>(DB).select().from(usage)).toHaveLength(2);
  });

  it("stops a model that never answers, and survives a tool that fails or does not exist", async () => {
    const { admin, ask } = await setUp();
    connectModel();
    replies = [
      calls("cancel_booking", { price: 1 }),
      calls("find_bookings", { from: "soon" }),
      ...Array.from({ length: 4 }, () => calls("online_checkin_status")),
    ];
    const answer = (await (await ask(admin, "Loop")).json()) as Answer;
    expect(answer.answer).toContain("too many steps");
    expect(asked).toHaveLength(6);
    expect(asked[1]?.messages.at(-1)?.content[0]).toMatchObject({
      isError: true,
      content: "There is no such tool.",
    });
    expect(asked[2]?.messages.at(-1)?.content[0]).toMatchObject({ isError: true });

    replies = [{ stop: "refusal" }];
    expect(((await (await ask(admin, "No")).json()) as Answer).answer).toContain("can't help");
    expect((await ask(admin, "   ")).status).toBe(422);
  });

  it("hides why a tool broke, cuts a very long answer and limits the questions", async () => {
    const { admin, ask } = await setUp();
    connectModel();
    const registry = app.get(McpRegistry);
    const inputSchema = { hotelId: z.uuid() };
    const annotations = { readOnlyHint: true };
    registry.add((server) => {
      server.registerTool("broken", { inputSchema, annotations }, async () => {
        throw new Error("the password is hunter2");
      });
      server.registerTool("long", { inputSchema, annotations }, async () =>
        mcpText("x".repeat(20_000)),
      );
    });
    replies = [calls("broken"), calls("long"), says("Done.")];
    await ask(admin, "Try");
    expect(asked[1]?.messages.at(-1)?.content[0]).toMatchObject({
      isError: true,
      content: "That could not be looked up.",
    });
    expect(lastResult().content.length).toBeLessThan(12_100);
    expect(lastResult().content).toContain("[cut: ask for less]");

    let status = 200;
    for (let count = 0; count < 60 && status === 200; count++) {
      replies = [says("Ok.")];
      status = (await ask(admin, `Again ${count}`)).status;
    }
    expect(status).toBe(429);
  });

  it("hides what a person types about a guest, and shows it back in the answer", async () => {
    const { admin, ask, chat } = await setUp();
    connectModel();
    replies = [says("[name_1] is in 101. Writing to [email_1].")];
    const text = "Where is Ana Gil? Mail ana@example.com, DNI 12345678Z, phone 600 000 000";
    const first = (await (await ask(admin, text)).json()) as Answer;
    expect(first.answer).toBe("Ana Gil is in 101. Writing to ana@example.com.");
    const leaving = JSON.stringify(asked);
    for (const secret of ["Ana Gil", "ana@example.com", "12345678Z", "600 000 000"]) {
      expect(leaving).not.toContain(secret);
    }
    // What is kept is what was said.
    const kept = await (await chat(admin, `/conversations/${first.conversationId}`)).json();
    expect(kept).toMatchObject([{ content: text }, { content: first.answer }]);
  });

  it("lets an outside assistant propose a check-in: says what is missing, then waits for a person", async () => {
    const { admin, hotel, person } = await setUp({ arrival: 0 });
    const clerk = await person("rui@example.com", "Rui Paz");
    const bookingId = await stayOf(clerk, hotel);
    const user = (await (await clerk.request("/api/me")).json()) as User;
    const tool = app
      .get(McpRegistry)
      .tools({ user, channel: "ai", clientName: "Claude" })
      .find((each) => each.name === "check_in_guest");
    const checkIn = async (given: object = {}) => {
      const answer = await tool?.run({ hotelId: hotel, bookingId, ...given });
      return { content: answer?.content[0]?.text ?? "", isError: answer?.isError };
    };

    expect(JSON.parse((await checkIn()).content)).toEqual({
      missing: ["phone", "country", "document"],
    });
    expect(await pendingOf(clerk)).toEqual([]);

    const given = { phone: "600 000 000", country: "Spain", document: "AB1234567" };
    expect((await checkIn(given)).content).toContain("Waiting for a person");
    const [proposal] = await pendingOf(clerk);
    expect(proposal).toMatchObject({
      kind: "check_in_guest",
      clientName: "Claude",
      payload: { hotelId: hotel, guest: "Ana Gil", room: "101" },
    });
    // Nothing has changed until a person confirms.
    expect((await deskOf(admin, hotel)).bookings[0]?.status).toBe("confirmed");

    await clerk.request(`/api/proposals/${proposal?.id}/confirm`, { method: "POST" });
    const desk = await deskOf(admin, hotel);
    expect(desk.bookings[0]?.status).toBe("checked_in");
    expect(desk.guests[0]).toMatchObject({ phone: "600 000 000", document: "AB1234567" });
    // The guest's data does not stay in the decided proposal.
    const kept = await app.get<Database>(DB).select().from(proposals);
    expect(JSON.stringify(kept)).not.toContain("AB1234567");

    expect(await checkIn()).toEqual({
      isError: true,
      content: "Only a confirmed booking can check in",
    });
  });

  it("proposes sending the check-in link, and sends it only when confirmed", async () => {
    const { admin, hotel, ask } = await setUp();
    connectModel();
    const bookingId = await stayOf(admin, hotel);
    replies = [calls("send_checkin_link", { bookingId }), says("It is off.")];
    await ask(admin, "Send her the link");
    expect(lastResult()).toMatchObject({ isError: true });

    await admin.request(`/api/hotels/${hotel}/checkin/settings`, {
      method: "PUT",
      body: { enabled: true, roomChoice: false },
    });
    replies = [calls("send_checkin_link", { bookingId }), says("Confirm it.")];
    sent = [];
    await ask(admin, "Now");
    expect(sent).toEqual([]);
    const [proposal] = await pendingOf(admin);
    const confirmed = await admin.request(`/api/proposals/${proposal?.id}/confirm`, {
      method: "POST",
    });
    expect(confirmed.status).toBe(204);
    expect(sent.map((mail) => mail.to)).toEqual(["ana@example.com"]);
  });
});

describe("booking by talking", () => {
  it("puts a filled form on the screen and writes nothing", async () => {
    const base = await setUp();
    connectModel();
    replies = [
      calls("open_booking_form", { guest: "Carlos Saporiti", checkIn: inDays(0) }),
      says("The form is below."),
      calls("open_booking_form", { checkIn: "tomorrow" }),
      says("Sorry."),
    ];
    const ask = async (text: string) => {
      const body = { method: "POST", body: { text } };
      const path = `/api/hotels/${base.hotel}/assistant/messages`;
      return (await (await base.admin.request(path, body)).json()) as { form?: object };
    };
    const before = (await deskOf(base.admin, base.hotel)).bookings.length;

    expect((await ask("Book Carlos Saporiti from today")).form).toEqual({
      kind: "booking",
      guest: "Carlos Saporiti",
      checkIn: inDays(0),
    });
    expect((await ask("Book tomorrow")).form).toBeUndefined();
    expect(lastResult().isError).toBe(true);
    expect((await deskOf(base.admin, base.hotel)).bookings).toHaveLength(before);
    expect(await pendingOf(base.admin)).toEqual([]);
  });
});

describe("check-in at the desk by talking", () => {
  it("opens its form with what was said, only for a booking that can check in", async () => {
    const base = await setUp({ arrival: 0 });
    connectModel();
    const bookingId = await stayOf(base.admin, base.hotel);
    const ask = async (text: string) => {
      const body = { method: "POST", body: { text } };
      const path = `/api/hotels/${base.hotel}/assistant/messages`;
      return (await (await base.admin.request(path, body)).json()) as { form?: object };
    };

    replies = [
      calls("open_checkin_form", { bookingId, document: "[document_1]" }),
      says("The form is below."),
    ];
    expect((await ask("Check Ana Gil in, passport AB1234567")).form).toEqual({
      kind: "checkIn",
      bookingId,
      document: "AB1234567",
    });
    expect(JSON.stringify(asked)).not.toContain("AB1234567");
    // Opening it changes nothing.
    expect((await deskOf(base.admin, base.hotel)).bookings[0]?.status).toBe("confirmed");

    replies = [calls("open_checkin_form", { bookingId: base.hotel }), says("Not found.")];
    expect((await ask("Check nobody in")).form).toBeUndefined();
    expect(lastResult()).toMatchObject({ isError: true, content: "There is no such booking." });
  });

  it("does not open it before the day", async () => {
    const base = await setUp();
    connectModel();
    const bookingId = await stayOf(base.admin, base.hotel);
    replies = [calls("open_checkin_form", { bookingId }), says("Not yet.")];
    await base.admin.request(`/api/hotels/${base.hotel}/assistant/messages`, {
      method: "POST",
      body: { text: "Check Ana Gil in" },
    });
    expect(lastResult().content).toBe("Their check-in day has not come.");
  });
});

describe("a form already open", () => {
  it("is told to the model, which fills that one", async () => {
    const base = await setUp();
    connectModel();
    replies = [says("Done.")];
    const path = `/api/hotels/${base.hotel}/assistant/messages`;
    const form = { kind: "checkIn", bookingId: base.hotel };
    await base.admin.request(path, { method: "POST", body: { text: "Spain", form } });
    expect(asked[0]?.system.context).toContain(`check-in form of booking ${base.hotel} is open`);

    replies = [says("Done.")];
    await base.admin.request(path, {
      method: "POST",
      body: { text: "Ana", form: { kind: "booking" } },
    });
    expect(asked.at(-1)?.system.context).toContain("booking form is open");

    const odd = { method: "POST", body: { text: "Hi", form: { kind: "checkIn", bookingId: "x" } } };
    expect((await base.admin.request(path, odd)).status).toBe(422);
  });
});

describe("traces", () => {
  type Kept = {
    source: string;
    hotel: string;
    person: string;
    outcome: string;
    steps: { kind: string; name?: string; failed?: boolean }[];
  };

  it("keeps what was done for an answer, and nothing of what was said", async () => {
    const { admin, person, ask } = await setUp();
    connectModel();
    const clerk = await person("rui@example.com", "Rui Paz");
    const dates = { from: inDays(0), to: inDays(30) };
    replies = [calls("find_bookings", dates), calls("ana@example.com"), says("Ana Gil soon.")];
    await ask(clerk, "When does Ana Gil arrive?");

    const response = await admin.request("/api/assistant/traces");
    const [kept] = (await response.json()) as Kept[];
    expect(kept).toMatchObject({
      source: "staff",
      hotel: "Hotel Mar",
      person: "Rui Paz",
      outcome: "answered",
      steps: [
        { kind: "model" },
        { kind: "tool", name: "find_bookings", failed: false },
        { kind: "model" },
        { kind: "tool", name: "unknown", failed: true },
        { kind: "model" },
      ],
    });
    expect(JSON.stringify(kept)).not.toMatch(/Ana|ana@|arrive/);
  });

  it("says how an answer ended, even when it failed", async () => {
    const { admin, ask } = await setUp();
    connectModel();
    replies = [{ stop: "refusal" }];
    await ask(admin, "First");
    replies = Array.from({ length: 6 }, () => calls("find_bookings"));
    await ask(admin, "Second");
    vi.spyOn(app.get(ModelClient), "complete").mockRejectedValue(new Error("down"));
    expect((await ask(admin, "Third")).status).toBe(500);

    const response = await admin.request("/api/assistant/traces");
    const kept = (await response.json()) as Kept[];
    expect(kept.map((each) => each.outcome)).toEqual(["failed", "tooManySteps", "refused"]);
  });

  it("still lists the trace of a hotel it cannot read", async () => {
    const { admin, ask } = await setUp();
    connectModel();
    replies = [says("Done.")];
    await ask(admin, "Hello");
    vi.spyOn(app.get(StaysService), "hotel").mockRejectedValue(new Error("gone"));
    const response = await admin.request("/api/assistant/traces");
    expect(await response.json()).toMatchObject([{ hotel: "Removed hotel", person: "Jane Doe" }]);
  });

  it("is only for platform administrators", async () => {
    const { hotel, admin, person } = await setUp();
    const clerk = await person("rui@example.com", "Rui Paz");
    await admin.request(`/api/hotels/${hotel}/staff`, {
      method: "POST",
      body: { email: "mar@example.com", name: "Mar Sol", role: "manager" },
    });
    expect((await clerk.request("/api/assistant/traces")).status).toBe(403);
    const token = /invitation#([\w-]+)/.exec(sent.at(-1)?.text ?? "")?.[1];
    const password = "green-river-kettle-moon-17";
    await new Browser().request("/api/invitations/accept", {
      method: "POST",
      body: { token, password },
    });
    const manager = new Browser();
    await manager.login(password, "mar@example.com");
    expect((await manager.request("/api/assistant/traces")).status).toBe(403);
    expect((await new Browser().request("/api/assistant/traces")).status).toBe(401);
  });
});
