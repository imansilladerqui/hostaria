import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { McpRegistry } from "../src/kernel/mcp/registry.js";
import { anyWordOf, CHUNK_CHARS, chunksOf } from "../src/modules/assistant/chunks.js";
import { ADMIN, Browser, resetData, startApp } from "./harness.js";

const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const BREAKFAST = {
  title: "Desayuno",
  content: "Se sirve de 8 a 10:30 en la terraza.\n\nCuesta 12 euros por persona.",
};
const PARKING = { title: "Parking", content: "El aparcamiento es gratuito. Hay 10 plazas." };

let app: INestApplication;
let sent: string[];

beforeAll(async () => {
  app = await startApp();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await resetData(app);
  sent = [];
  vi.spyOn(app.get(MailClient), "send").mockImplementation(async (mail) => {
    sent.push(mail.text);
    return {};
  });
});
afterAll(() => app.close());

const setUp = async () => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const hotelCalled = async (name: string) => {
    const made = await admin.request("/api/hotels", { method: "POST", body: { ...HOTEL, name } });
    return ((await made.json()) as { id: string }).id;
  };
  const hotel = await hotelCalled("Hotel Mar");
  const other = await hotelCalled("Hotel Sol");
  const person = async (email: string, role: "manager" | "reception") => {
    const body = { email, name: "Rui Paz", role };
    await admin.request(`/api/hotels/${hotel}/staff`, { method: "POST", body });
    const token = /invitation#([\w-]+)/.exec(sent.at(-1) ?? "")?.[1];
    const password = "green-river-kettle-moon-17";
    await new Browser().request("/api/invitations/accept", {
      method: "POST",
      body: { token, password },
    });
    const browser = new Browser();
    await browser.login(password, email);
    return browser;
  };
  const path = `/api/hotels/${hotel}/documents`;
  const write = async (body: object, who = admin) => who.request(path, { method: "POST", body });
  return { admin, hotel, other, person, path, write };
};

type Found = { found: { title: string; text: string }[]; titles: string[] };

/** Through the tool, as the chat and an outside assistant do. */
const search = async (hotelId: string, query: string, email = ADMIN.email) => {
  const admin = new Browser();
  await admin.login(ADMIN.password, email);
  const me = (await (await admin.request("/api/me")).json()) as { id: string };
  const actor = { user: { id: me.id, email, name: "Jane Doe" }, channel: "ai" as const };
  const tool = app
    .get(McpRegistry)
    .tools(actor)
    .find((each) => each.name === "search_documents");
  const result = await tool?.run({ hotelId, query });
  return JSON.parse(result?.content[0]?.text ?? "{}") as Found;
};

describe("hotel documents", () => {
  it("are found by their words, in the forms a question takes", async () => {
    const { hotel, write } = await setUp();
    await write(BREAKFAST);
    await write(PARKING);
    expect((await search(hotel, "¿a qué hora desayunan?")).found[0]?.title).toBe("Desayuno");
    expect((await search(hotel, "aparcamientos")).found[0]?.title).toBe("Parking");
    expect(await search(hotel, "mascotas")).toEqual({
      found: [],
      titles: ["Desayuno", "Parking"],
    });
    expect((await search(hotel, "¿?")).found).toEqual([]);
  });

  it("stay in their own hotel", async () => {
    const { other, write } = await setUp();
    await write(BREAKFAST);
    expect(await search(other, "desayuno")).toEqual({ found: [], titles: [] });
  });

  it("are searched anew after a change, and gone after removing", async () => {
    const { admin, hotel, path, write } = await setUp();
    const { id } = (await (await write(BREAKFAST)).json()) as { id: string };
    const changed = await admin.request(`${path}/${id}`, { method: "PATCH", body: PARKING });
    expect(changed.status).toBe(200);
    expect((await search(hotel, "desayuno")).found).toEqual([]);
    expect((await search(hotel, "aparcamiento")).found).toHaveLength(1);
    expect((await admin.request(`${path}/${id}`, { method: "DELETE" })).status).toBe(204);
    expect(await search(hotel, "aparcamiento")).toEqual({ found: [], titles: [] });
    expect((await admin.request(`${path}/${id}`, { method: "DELETE" })).status).toBe(404);
    const gone = await admin.request(`${path}/${id}`, { method: "PATCH", body: PARKING });
    expect(gone.status).toBe(404);
  });

  it("are written by managers and only read by reception", async () => {
    const { hotel, other, path, person, write } = await setUp();
    const manager = await person("mar@example.com", "manager");
    const made = await write(BREAKFAST, manager);
    expect(made.status).toBe(201);
    const { id } = (await made.json()) as { id: string };
    const clerk = await person("rui@example.com", "reception");
    expect(await (await clerk.request(path)).json()).toMatchObject({
      name: "Hotel Mar",
      documents: [BREAKFAST],
    });
    expect((await write(PARKING, clerk)).status).toBe(403);
    const patch = { method: "PATCH", body: PARKING };
    expect((await clerk.request(`${path}/${id}`, patch)).status).toBe(403);
    expect((await clerk.request(`${path}/${id}`, { method: "DELETE" })).status).toBe(403);
    expect((await clerk.request(`/api/hotels/${other}/documents`)).status).toBe(404);
    expect((await new Browser().request(path)).status).toBe(401);
    expect((await search(hotel, "desayuno")).found).toHaveLength(1);
  });

  it("have a limit", async () => {
    const { write } = await setUp();
    for (let number = 0; number < 50; number++) await write(PARKING);
    expect((await write(PARKING)).status).toBe(409);
    expect((await write({ title: "x", content: "" })).status).toBe(422);
  });
});

describe("cutting documents", () => {
  it("keeps paragraphs together while they fit", () => {
    expect(chunksOf("One.\n\nTwo.")).toEqual(["One.\n\nTwo."]);
    const long = "word ".repeat(400).trim();
    const pieces = chunksOf(`${long}\n\n${"x".repeat(CHUNK_CHARS + 5)}`);
    expect(pieces.every((piece) => piece.length <= CHUNK_CHARS)).toBe(true);
    expect(pieces.join("").replaceAll(/\s/g, "")).toContain("x".repeat(CHUNK_CHARS + 5));
  });

  it("searches for any word, without accents or signs", () => {
    expect(anyWordOf("¿Hay café & té?")).toBe("hay | cafe | te");
  });
});
