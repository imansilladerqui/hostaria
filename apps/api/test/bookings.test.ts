import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Mail, MailClient } from "../src/kernel/mail/mailClient.js";
import { RetentionService } from "../src/modules/hotels/retention.service.js";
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
const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const CLERK = { email: "rui@example.com", name: "Rui Paz", role: "reception" };

type Desk = {
  rooms: { id: string; number: string; floor: number | null; category: string }[];
  guests: { id: string; name: string }[];
  bookings: { id: string; roomId: string; price: number | null; status: string }[];
};
type Inventory = {
  canManage: boolean;
  currency: string;
  categories: { id: string; name: string; price: number | null }[];
  rooms: { id: string; number: string; categoryId: string; price: number | null }[];
};

const send = (browser: Browser, method: string, path: string, body?: unknown) =>
  browser.request(`/api/hotels/${path}`, { method, body });
const idFrom = async (response: Response) => ((await response.json()) as { id: string }).id;
const inventory = async (browser: Browser, hotel: string) =>
  (await (await browser.request(`/api/hotels/${hotel}/inventory`)).json()) as Inventory;

const setUp = async () => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const hotel = await idFrom(await admin.request("/api/hotels", { method: "POST", body: HOTEL }));
  const double = await idFrom(await send(admin, "POST", `${hotel}/categories`, { name: "Double" }));
  return { admin, hotel, double };
};

const clerkOf = async (admin: Browser, hotel: string) => {
  await send(admin, "POST", `${hotel}/staff`, CLERK);
  const token = /invitation#([\w-]+)/.exec(sent.at(-1)?.text ?? "")?.[1];
  await new Browser().request("/api/invitations/accept", {
    method: "POST",
    body: { token, password: PASSWORD },
  });
  const clerk = new Browser();
  expect((await clerk.login(PASSWORD, CLERK.email)).status).toBe(200);
  return clerk;
};

const desk = async (browser: Browser, hotel: string) =>
  (await (await browser.request(`/api/hotels/${hotel}/desk`)).json()) as Desk;

const GUEST = { name: "Ana Gil", email: "Ana@example.com" };
/** Days from today, so what is taken by hand is never in the past. */
const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const STAY = { checkIn: inDays(30), checkOut: inDays(33) };

const withRoom = async () => {
  const base = await setUp();
  const { admin, hotel, double } = base;
  await send(admin, "PUT", `${hotel}/categories/${double}/price`, { price: 80 });
  const room = await idFrom(
    await send(admin, "POST", `${hotel}/rooms`, { number: "101", categoryId: double, price: null }),
  );
  const guest = await idFrom(await send(admin, "POST", `${hotel}/guests`, GUEST));
  return { ...base, room, guest };
};

const PAPERS = { ...GUEST, phone: "600000000", country: "Spain", document: "X123" };

describe("guests and bookings", () => {
  it("keeps the agreed price and refuses two stays in a room on one night", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const booking = { guestId: guest, roomId: room, ...STAY };
    const id = await idFrom(await send(admin, "POST", `${hotel}/bookings`, booking));
    expect((await send(admin, "POST", `${hotel}/bookings`, booking)).status).toBe(409);
    // Leaving on the day another arrives is not an overlap.
    const next = { ...booking, checkIn: inDays(33), checkOut: inDays(34), price: 99 };
    expect((await send(admin, "POST", `${hotel}/bookings`, next)).status).toBe(201);
    expect((await desk(admin, hotel)).bookings.map((each) => each.price)).toEqual([80, 99]);

    const backwards = { ...booking, checkIn: inDays(61), checkOut: inDays(60) };
    expect((await send(admin, "POST", `${hotel}/bookings`, backwards)).status).toBe(422);
    expect((await send(admin, "DELETE", `${hotel}/rooms/${room}`)).status).toBe(409);
    expect((await send(admin, "DELETE", `${hotel}/guests/${guest}`)).status).toBe(409);

    expect((await send(admin, "POST", `${hotel}/bookings/${id}/cancel`)).status).toBe(204);
    expect((await send(admin, "POST", `${hotel}/bookings`, booking)).status).toBe(201);
    const changed = { ...booking, price: 70, status: "checked_in", checkIn: inDays(20) };
    const overlapping = await send(admin, "PATCH", `${hotel}/bookings/${id}`, changed);
    expect(overlapping.status).toBe(409);
  });

  it("takes no past check-in by hand, but keeps the ones imported", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const past = { checkIn: inDays(-10), checkOut: inDays(-7) };
    const booking = { guestId: guest, roomId: room, ...past };
    const refused = await send(admin, "POST", `${hotel}/bookings`, booking);
    expect(refused.status).toBe(422);
    const imported = { bookings: [{ guest: GUEST, room: "101", ...past }] };
    expect((await send(admin, "POST", `${hotel}/records`, imported)).status).toBe(201);
    const [old] = (await desk(admin, hotel)).bookings;
    // It can still be worked on, but not moved to another past day.
    const done = { ...booking, status: "checked_out" };
    expect((await send(admin, "PATCH", `${hotel}/bookings/${old?.id}`, done)).status).toBe(204);
    const moved = { ...done, checkIn: inDays(-9) };
    expect((await send(admin, "PATCH", `${hotel}/bookings/${old?.id}`, moved)).status).toBe(422);
    const seen = (await desk(admin, hotel)) as unknown as { rooms: { price: number }[] };
    expect(seen.rooms[0]?.price).toBe(80);
  });

  it("sums up every hotel for an administrator, and for nobody else", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const clerk = await clerkOf(admin, hotel);
    const today = { checkIn: inDays(0), checkOut: inDays(2) };
    await send(admin, "POST", `${hotel}/bookings`, { guestId: guest, roomId: room, ...today });
    expect((await clerk.request("/api/overview")).status).toBe(403);
    await send(admin, "POST", `${hotel}/records`, {
      bookings: [
        {
          guest: { name: "Leo" },
          room: "101",
          checkIn: inDays(30),
          checkOut: inDays(31),
          payments: [
            { method: "cash", amount: 0.1 },
            { method: "cash", amount: 0.2 },
          ],
        },
      ],
    });
    const seen = (await (await admin.request("/api/overview")).json()) as { days: object[] };
    expect(seen).toMatchObject({
      newHotels: 1,
      hotels: [{ name: "Hotel Mar", rooms: 1, taken: 1, guests: 2, newGuests: 2, collected: 0.3 }],
    });
    expect(seen.days).toHaveLength(14);
    expect(seen.days.at(-1)).toEqual({ guests: 2, bookings: 2, collected: { EUR: 0.3 } });
  });

  it("extends a stay, marks a no-show and lets only a manager take steps back", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const clerk = await clerkOf(admin, hotel);
    const book = async (from: number, to: number) => {
      const stay = { guestId: guest, roomId: room, checkIn: inDays(from), checkOut: inDays(to) };
      return send(clerk, "POST", `${hotel}/bookings`, stay);
    };
    const id = await idFrom(await book(0, 2));
    const at = `${hotel}/bookings/${id}`;
    const post = (path: string, body?: unknown) => send(clerk, "POST", `${at}${path}`, body);
    const account = async () =>
      (await (await clerk.request(`/api/hotels/${at}/account`)).json()) as object;

    expect((await post("/extend", { checkOut: inDays(3) })).status).toBe(409);
    expect((await post("/no-show")).status).toBe(204);
    expect((await post("/check-in", PAPERS)).status).toBe(409);
    expect(await account()).toMatchObject({ status: "no_show", nights: 0, total: 0 });
    expect((await post("/undo")).status).toBe(403);
    expect((await send(admin, "POST", `${at}/undo`)).status).toBe(204);
    expect((await send(admin, "POST", `${at}/undo`)).status).toBe(409);

    await post("/check-in", PAPERS);
    expect((await post("/no-show")).status).toBe(409);
    expect((await post("/extend", { checkOut: inDays(2) })).status).toBe(409);
    expect((await post("/extend", { checkOut: inDays(900) })).status).toBe(409);
    const next = await idFrom(await book(3, 5));
    expect((await post("/extend", { checkOut: inDays(4) })).status).toBe(409);
    expect((await post("/extend", { checkOut: inDays(3) })).status).toBe(204);
    expect(await account()).toMatchObject({ nights: 3 });
    const later = `${hotel}/bookings/${next}`;
    expect((await send(clerk, "POST", `${later}/no-show`)).status).toBe(409);

    // A cancelled booking cannot come back once the room is someone else's.
    await send(clerk, "POST", `${later}/cancel`);
    await book(3, 5);
    expect((await send(admin, "POST", `${later}/undo`)).status).toBe(409);
  });

  it("keeps apart two people who share an email", async () => {
    const { admin, hotel } = await withRoom();
    const family = {
      guests: [GUEST, { name: "Leo Gil", email: GUEST.email }, { ...GUEST, name: "ANA GIL" }],
    };
    expect((await send(admin, "POST", `${hotel}/records`, family)).status).toBe(201);
    const names = (await desk(admin, hotel)) as unknown as { guests: { name: string }[] };
    expect(names.guests.map((each) => each.name)).toEqual(["Ana Gil", "Leo Gil"]);
  });

  it("emails the guest a confirmation, but not for what is imported", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const answer = await send(admin, "POST", `${hotel}/bookings`, {
      guestId: guest,
      roomId: room,
      ...STAY,
    });
    expect(await answer.json()).toMatchObject({
      confirmation: { to: "ana@example.com", sent: true },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "ana@example.com", subject: "Tu reserva en Hotel Mar" });
    expect(sent[0]?.text).toContain("Habitación: 101 (Double)\n\nEstancia: 3 noches");
    expect(sent[0]?.text).toMatch(/Precio por noche: 80,00\s€/);
    expect(sent[0]?.text).toMatch(/Total: 240,00\s€/);
    expect(sent[0]?.html).toMatch(/240,00\s€<\/td>/);

    const imported = {
      bookings: [{ guest: GUEST, room: "101", checkIn: inDays(50), checkOut: inDays(51) }],
    };
    await send(admin, "POST", `${hotel}/records`, imported);
    const silent = await idFrom(await send(admin, "POST", `${hotel}/guests`, { name: "Leo" }));
    const later = { guestId: silent, roomId: room, checkIn: inDays(60), checkOut: inDays(61) };
    await send(admin, "POST", `${hotel}/bookings`, later);
    expect(sent).toHaveLength(1);

    vi.spyOn(app.get(MailClient), "send").mockRejectedValue(new Error("down"));
    const next = { guestId: guest, roomId: room, checkIn: inDays(70), checkOut: inDays(71) };
    const kept = await send(admin, "POST", `${hotel}/bookings`, next);
    expect(kept.status).toBe(201);
    expect(await kept.json()).toMatchObject({ confirmation: { sent: false } });
  });

  it("checks in with a document, and checks out once the account is settled", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const clerk = await clerkOf(admin, hotel);
    const today = { checkIn: inDays(0), checkOut: inDays(2) };
    const id = await idFrom(
      await send(clerk, "POST", `${hotel}/bookings`, { guestId: guest, roomId: room, ...today }),
    );
    const at = `${hotel}/bookings/${id}`;
    const post = (path: string, body?: unknown) => send(clerk, "POST", `${at}${path}`, body);
    expect((await post("/check-out")).status).toBe(409);
    for (const missing of ["name", "email", "phone", "country", "document"]) {
      expect((await post("/check-in", { ...PAPERS, [missing]: null })).status).toBe(422);
    }
    expect((await post("/check-in", PAPERS)).status).toBe(204);
    expect((await post("/check-in", PAPERS)).status).toBe(409);
    const early = { guestId: guest, roomId: room, ...today };
    expect((await send(clerk, "PATCH", at, early)).status).toBe(409);
    expect((await post("/check-out")).status).toBe(409);

    const line = await idFrom(await post("/charges", { description: "Parking", amount: 0.1 }));
    await post("/charges", { description: "Breakfast", amount: 0.2 });
    const wrong = await idFrom(await post("/payments", { method: "cash", amount: 5 }));
    // Taking a line off is a manager's: reception is refused.
    expect((await send(clerk, "DELETE", `${at}/payments/${wrong}`)).status).toBe(403);
    expect((await send(admin, "DELETE", `${at}/payments/${wrong}`)).status).toBe(204);
    expect((await send(admin, "DELETE", `${at}/payments/${wrong}`)).status).toBe(404);
    const account = async () =>
      (await (await clerk.request(`/api/hotels/${at}/account`)).json()) as object;
    expect(await account()).toMatchObject({ nights: 2, total: 160.3, paid: 0, balance: 160.3 });
    const untold = await post("/payments", { method: "card", amount: 160.3 });
    expect(untold.status).toBe(422);
    await post("/payments", { method: "card", amount: 160.3, reference: "TPV-0042" });
    expect((await post("/check-out")).status).toBe(204);
    expect(await account()).toMatchObject({
      balance: 0,
      status: "checked_out",
      payments: [{ method: "card", reference: "TPV-0042" }],
    });
    expect((await post("/charges", { description: "Late", amount: 1 })).status).toBe(409);
    expect((await send(admin, "DELETE", `${at}/charges/${line}`)).status).toBe(409);
    const edit = { guestId: guest, roomId: room, ...today };
    expect((await send(clerk, "PATCH", at, edit)).status).toBe(409);
  });

  it("frees the room whenever the desk says: early leaving, cancelling and refunds", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const clerk = await clerkOf(admin, hotel);
    const book = async (from: number, to: number) => {
      const stay = { guestId: guest, roomId: room, checkIn: inDays(from), checkOut: inDays(to) };
      return send(clerk, "POST", `${hotel}/bookings`, stay);
    };
    const id = await idFrom(await book(0, 4));
    const at = `${hotel}/bookings/${id}`;
    const post = (path: string, body?: unknown) => send(clerk, "POST", `${at}${path}`, body);
    const account = async () =>
      (await (await clerk.request(`/api/hotels/${at}/account`)).json()) as object;
    expect((await post("/leave-today")).status).toBe(409);
    await post("/check-in", PAPERS);
    await post("/payments", { method: "cash", amount: 320 });
    expect((await post("/leave-today")).status).toBe(204);
    expect((await post("/leave-today")).status).toBe(409);
    expect(await account()).toMatchObject({ nights: 1, balance: -240 });
    expect((await post("/payments", { method: "cash", amount: 0 })).status).toBe(422);
    expect((await post("/payments", { method: "cash", amount: -240 })).status).toBe(403);
    await send(admin, "POST", `${at}/payments`, { method: "cash", amount: -240 });
    expect((await post("/check-out")).status).toBe(204);
    expect((await post("/cancel")).status).toBe(409);

    const next = await idFrom(await book(0, 2));
    const other = `${hotel}/bookings/${next}`;
    await send(clerk, "POST", `${other}/check-in`, PAPERS);
    await send(clerk, "POST", `${other}/payments`, { method: "cash", amount: 50 });
    expect((await send(clerk, "POST", `${other}/cancel`)).status).toBe(409);
    await send(admin, "POST", `${other}/undo`);
    expect((await send(clerk, "POST", `${other}/cancel`)).status).toBe(204);
    const refunded = await send(admin, "POST", `${other}/payments`, {
      method: "cash",
      amount: -50,
    });
    expect(refunded.status).toBe(201);
    const after = await clerk.request(`/api/hotels/${other}/account`);
    expect(await after.json()).toMatchObject({ nights: 0, total: 0, balance: 0 });
    expect((await book(0, 2)).status).toBe(201);
  });

  it("moves a stay to another free room, keeping the price, also with the guest in house", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const clerk = await clerkOf(admin, hotel);
    await send(admin, "POST", `${hotel}/records`, {
      rooms: [{ number: "205", category: "Double", price: 120, floor: 2 }],
    });
    const other = (await desk(admin, hotel)).rooms.find((each) => each.number === "205");
    expect(other).toMatchObject({ floor: 2, category: "Double" });
    const stay = { guestId: guest, roomId: room, checkIn: inDays(0), checkOut: inDays(2) };
    const id = await idFrom(await send(clerk, "POST", `${hotel}/bookings`, stay));
    const move = (roomId: string) =>
      send(clerk, "POST", `${hotel}/bookings/${id}/move`, { roomId });
    await send(clerk, "POST", `${hotel}/bookings/${id}/check-in`, PAPERS);
    const next = { ...stay, roomId: other?.id, checkIn: inDays(1) };
    const taken = await idFrom(await send(clerk, "POST", `${hotel}/bookings`, next));
    expect((await move(other?.id as string)).status).toBe(409);
    await send(clerk, "POST", `${hotel}/bookings/${taken}/cancel`);
    expect((await move("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await move(other?.id as string)).status).toBe(204);
    const moved = (await desk(admin, hotel)).bookings.find((each) => each.id === id);
    expect(moved).toMatchObject({ roomId: other?.id, price: 80, status: "checked_in" });
    await send(admin, "POST", `${hotel}/bookings/${id}/undo`);
    await send(clerk, "POST", `${hotel}/bookings/${id}/cancel`);
    expect((await move(room)).status).toBe(409);
  });

  it("keeps the history an import brings, and refuses a check-in before its day", async () => {
    const { admin, hotel } = await withRoom();
    const imported = {
      bookings: [
        {
          guest: GUEST,
          room: "101",
          checkIn: inDays(-5),
          checkOut: inDays(-4),
          status: "checked_out",
          charges: [{ description: "Minibar", amount: 5 }],
          payments: [{ method: "transfer", amount: 85 }],
        },
        { guest: GUEST, room: "101", ...STAY },
      ],
    };
    expect((await send(admin, "POST", `${hotel}/records`, imported)).status).toBe(201);
    const [old, next] = (await desk(admin, hotel)).bookings;
    const account = await admin.request(`/api/hotels/${hotel}/bookings/${old?.id}/account`);
    expect(await account.json()).toMatchObject({ total: 85, paid: 85 });
    const early = await send(admin, "POST", `${hotel}/bookings/${next?.id}/check-in`, PAPERS);
    expect(early.status).toBe(409);
  });

  it("lets reception work the desk, and keeps each hotel's apart", async () => {
    const { admin, hotel, room, guest } = await withRoom();
    const clerk = await clerkOf(admin, hotel);
    const own = await idFrom(await send(clerk, "POST", `${hotel}/guests`, { name: "Leo" }));
    expect((await send(clerk, "PATCH", `${hotel}/guests/${own}`, { name: "Leo P" })).status).toBe(
      204,
    );
    expect((await send(clerk, "DELETE", `${hotel}/guests/${own}`)).status).toBe(204);
    const rooms = { rooms: [{ number: "9", category: "Double" }] };
    expect((await send(clerk, "POST", `${hotel}/records`, rooms)).status).toBe(403);
    // Nor money given back through an import.
    const stay = { guest: { name: "Leo" }, room: "101", checkIn: inDays(40), checkOut: inDays(41) };
    const refund = { bookings: [{ ...stay, payments: [{ method: "cash", amount: -5 }] }] };
    expect((await send(clerk, "POST", `${hotel}/records`, refund)).status).toBe(403);

    const other = await idFrom(
      await admin.request("/api/hotels", { method: "POST", body: { ...HOTEL, name: "Other" } }),
    );
    expect((await send(clerk, "GET", `${other}/desk`)).status).toBe(404);
    const foreign = { guestId: guest, roomId: room, ...STAY };
    expect((await send(admin, "POST", `${other}/bookings`, foreign)).status).toBeGreaterThan(400);
    expect((await desk(admin, other)).bookings).toEqual([]);
  });

  it("adds records that name each other, all or none, and does not repeat them", async () => {
    const { admin, hotel } = await setUp();
    const records = {
      categories: [{ name: "Suite", price: 200 }],
      rooms: [{ number: "301", category: "suite" }],
      guests: [{ name: "No Contact" }],
      bookings: [{ guest: GUEST, room: "301", ...STAY }],
    };
    for (let times = 0; times < 2; times++) {
      expect((await send(admin, "POST", `${hotel}/records`, records)).status).toBe(201);
    }
    expect((await inventory(admin, hotel)).rooms).toHaveLength(1);
    const seen = await desk(admin, hotel);
    expect(seen.guests).toHaveLength(2);
    expect(seen.bookings).toMatchObject([{ price: 200 }]);

    const broken = {
      categories: [{ name: "Attic" }],
      bookings: [{ guest: { name: "Eva" }, room: "999", ...STAY }],
    };
    expect((await send(admin, "POST", `${hotel}/records`, broken)).status).toBe(422);
    const clash = { bookings: [{ guest: { name: "Eva" }, room: "301", ...STAY }] };
    expect((await send(admin, "POST", `${hotel}/records`, clash)).status).toBe(409);
    expect((await inventory(admin, hotel)).categories).toHaveLength(2);
    expect((await desk(admin, hotel)).guests).toHaveLength(2);
  });

  it("lets an assistant propose records that wait for you", async () => {
    const { admin, hotel } = await setUp();
    const { access_token } = await authorize(admin, "mcp");
    const call = async (args: object) => {
      const response = await fetch(`${URL_BASE}/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${access_token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "add_records", arguments: { hotelId: hotel, ...args } },
        }),
      });
      return response.text();
    };
    expect(await call({ rooms: [{ number: "1", category: "Nope" }] })).toContain("no category");
    const records = { rooms: [{ number: "101", category: "Double" }] };
    expect(await call(records)).toContain("Proposal created, nothing was added yet: 1 rooms (101)");
    expect((await inventory(admin, hotel)).rooms).toEqual([]);
    const [proposal] = (await (await admin.request("/api/proposals")).json()) as { id: string }[];
    await admin.request(`/api/proposals/${proposal?.id}/confirm`, { method: "POST" });
    expect((await inventory(admin, hotel)).rooms).toHaveLength(1);
  });
});

describe("keeping guest data", () => {
  it("forgets the details after three years and the name after six", async () => {
    const { admin, hotel, room } = await withRoom();
    const guestId = await idFrom(await send(admin, "POST", `${hotel}/guests`, PAPERS));
    await send(admin, "POST", `${hotel}/bookings`, { guestId, roomId: room, ...STAY });
    const retention = app.get(RetentionService);
    /** Some years and days after that stay ended. */
    const later = (years: number, days: number) => {
      const date = new Date(STAY.checkOut);
      date.setUTCFullYear(date.getUTCFullYear() + years);
      date.setUTCDate(date.getUTCDate() + days);
      return date;
    };
    const guest = async () => {
      const response = await admin.request(`/api/hotels/${hotel}/desk`);
      const { guests } = (await response.json()) as { guests: { id: string }[] };
      return guests.find((each) => each.id === guestId);
    };

    await retention.purge(later(3, -1));
    expect(await guest()).toMatchObject({ ...PAPERS, email: "ana@example.com" });
    await retention.purge(later(3, 1));
    expect(await guest()).toMatchObject({ name: PAPERS.name, email: null, document: null });
    await retention.purge(later(6, 1));
    expect(await guest()).toMatchObject({ name: "Removed guest" });
  });
});
