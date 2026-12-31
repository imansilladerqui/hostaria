import type { INestApplication } from "@nestjs/common";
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
const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const CLERK = { email: "rui@example.com", name: "Rui Paz", role: "reception" };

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

describe("categories, prices and rooms", () => {
  it("keeps a default price per category, and a room's own price", async () => {
    const { admin, hotel, double } = await setUp();
    const price = await send(admin, "PUT", `${hotel}/categories/${double}/price`, { price: 90.5 });
    expect(price.status).toBe(204);
    const room = { number: "101", categoryId: double, price: null };
    const id = await idFrom(await send(admin, "POST", `${hotel}/rooms`, room));
    await send(admin, "POST", `${hotel}/rooms`, { ...room, number: "102", price: 120 });
    let seen = await inventory(admin, hotel);
    expect(seen).toMatchObject({ canManage: true, currency: "EUR" });
    expect(seen.categories).toEqual([{ id: double, name: "Double", price: 90.5 }]);
    expect(seen.rooms.map((each) => [each.number, each.price])).toEqual([
      ["101", null],
      ["102", 120],
    ]);

    await send(admin, "PATCH", `${hotel}/rooms/${id}`, { ...room, number: "103", price: 99 });
    await send(admin, "PATCH", `${hotel}/categories/${double}`, { name: "Twin" });
    seen = await inventory(admin, hotel);
    expect(seen.categories[0]).toMatchObject({ name: "Twin", price: 90.5 });
    expect(seen.rooms.map((each) => each.number)).toEqual(["102", "103"]);

    const inUse = await send(admin, "DELETE", `${hotel}/categories/${double}`);
    expect(inUse.status).toBe(409);
    for (const each of seen.rooms) await send(admin, "DELETE", `${hotel}/rooms/${each.id}`);
    expect((await send(admin, "DELETE", `${hotel}/categories/${double}`)).status).toBe(204);
    expect((await inventory(admin, hotel)).categories).toEqual([]);
  });

  it("creates a category with its rooms, numbered after the highest", async () => {
    const { admin, hotel, double } = await setUp();
    await send(admin, "POST", `${hotel}/categories`, { name: "Family", rooms: 2 });
    await send(admin, "POST", `${hotel}/rooms`, { number: "A1", categoryId: double, price: null });
    await send(admin, "POST", `${hotel}/categories`, { name: "Suite", rooms: 1 });
    const numbers = (await inventory(admin, hotel)).rooms.map((each) => each.number);
    expect(numbers).toEqual(["101", "102", "103", "A1"]);
    await Promise.all(
      ["East", "West"].map((name) =>
        send(admin, "POST", `${hotel}/categories`, { name, rooms: 3 }),
      ),
    );
    expect((await inventory(admin, hotel)).rooms).toHaveLength(10);
    const many = await send(admin, "POST", `${hotel}/categories`, { name: "Huge", rooms: 101 });
    expect(many.status).toBe(422);
  });

  it("refuses repeated names, wrong prices and what belongs to another hotel", async () => {
    const { admin, hotel, double } = await setUp();
    const twice = await send(admin, "POST", `${hotel}/categories`, { name: "Double" });
    expect(twice.status).toBe(409);
    const room = { number: "1", categoryId: double, price: null };
    await send(admin, "POST", `${hotel}/rooms`, room);
    expect((await send(admin, "POST", `${hotel}/rooms`, room)).status).toBe(409);
    for (const price of [0, -1, 1.234, 2_000_000]) {
      const wrong = await send(admin, "PUT", `${hotel}/categories/${double}/price`, { price });
      expect(wrong.status).toBe(422);
    }
    const other = await idFrom(
      await admin.request("/api/hotels", { method: "POST", body: { ...HOTEL, name: "Other" } }),
    );
    expect((await send(admin, "POST", `${other}/rooms`, room)).status).toBe(404);
    const steal = await send(admin, "PUT", `${other}/categories/${double}/price`, { price: 1 });
    expect(steal.status).toBe(404);
    expect((await send(admin, "DELETE", `${other}/categories/${double}`)).status).toBe(404);
  });

  it("keeps the hotel's settings from reception", async () => {
    const { admin, hotel, double } = await setUp();
    const clerk = await clerkOf(admin, hotel);
    expect((await clerk.request(`/api/hotels/${hotel}/inventory`)).status).toBe(403);
    const price = await send(clerk, "PUT", `${hotel}/categories/${double}/price`, { price: 1 });
    expect(price.status).toBe(403);
    const add = await send(clerk, "POST", `${hotel}/categories`, { name: "Suite" });
    expect(add.status).toBe(403);
  });

  it("lets an assistant read, and propose a price that waits for you", async () => {
    const { admin, hotel, double } = await setUp();
    const { access_token } = await authorize(admin, "mcp");
    const call = async (name: string, args: object) => {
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
          params: { name, arguments: args },
        }),
      });
      return response.text();
    };
    expect(await call("list_rooms", { hotelId: hotel })).toContain("Double");
    const args = { hotelId: hotel, categoryId: double, price: 75 };
    expect(await call("set_category_price", args)).toContain("Proposal created");
    expect((await inventory(admin, hotel)).categories[0]?.price).toBeNull();
    const [proposal] = (await (await admin.request("/api/proposals")).json()) as { id: string }[];
    const confirm = await admin.request(`/api/proposals/${proposal?.id}/confirm`, {
      method: "POST",
    });
    expect(confirm.status).toBeLessThan(300);
    expect((await inventory(admin, hotel)).categories[0]?.price).toBe(75);
  });
});
