import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelClient } from "../src/kernel/ai/model.js";
import { MailClient } from "../src/kernel/mail/mailClient.js";
import { parseCsv } from "../src/modules/imports/csv.js";
import { ImportsService } from "../src/modules/imports/imports.service.js";
import { byNames, shapeOf } from "../src/modules/imports/mapping.js";
import { toRecords } from "../src/modules/imports/rows.js";
import { ADMIN, Browser, resetData, startApp } from "./harness.js";

const HOTEL = { name: "Hotel Mar", city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
const ROOMS = "Habitacion;Tipo;Precio\n101;Double;80,50\n102;Double;\n";
const STAYS = [
  "Guest,Room,Arrival,Departure,Email",
  '"Gil, Ana",101,03/02/2020,05/02/2020,ana@example.com',
  "Rui Paz,102,2099-01-10,2099-01-12,",
].join("\n");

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

// biome-ignore lint/suspicious/noExplicitAny: every endpoint answers with its own shape
type Answer = Record<string, any>;

const setUp = async () => {
  const admin = new Browser();
  await admin.login(ADMIN.password, ADMIN.email);
  const made = await admin.request("/api/hotels", { method: "POST", body: HOTEL });
  const hotel = `/api/hotels/${((await made.json()) as { id: string }).id}`;
  const base = `${hotel}/imports`;
  const person = async (email: string, role: "manager" | "reception") => {
    const body = { email, name: "Rui Paz", role };
    await admin.request(`${hotel}/staff`, { method: "POST", body });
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
  const send = async (path: string, body?: object, who = admin) => {
    const response = await who.request(
      `${base}${path}`,
      body ? { method: "POST", body } : undefined,
    );
    return { status: response.status, body: (await response.json()) as Answer };
  };
  return { base, send, person };
};

const file = (content: string, kind: string, mapping: object) => ({
  fileName: "export.csv",
  content,
  kind,
  mapping,
});
const rooms = file(ROOMS, "rooms", { number: "Habitacion", category: "Tipo", price: "Precio" });
const stays = file(STAYS, "bookings", {
  name: "Guest",
  room: "Room",
  checkIn: "Arrival",
  checkOut: "Departure",
  email: "Email",
});

describe("importing a file", () => {
  it("suggests, previews, adds and keeps a record of everything", async () => {
    const { send } = await setUp();
    const suggested = await send("/suggest", { fileName: "r.csv", content: ROOMS });
    expect(suggested.body).toMatchObject({ kind: "rooms", by: "names", mapping: rooms.mapping });

    const preview = await send("/preview", rooms);
    expect(preview.body).toMatchObject({ total: 2, problems: [] });
    expect(preview.body.added.rooms).toEqual(["101", "102"]);
    // A preview leaves nothing behind.
    expect((await send("")).body.imports).toEqual([]);

    expect((await send("", rooms)).status).toBe(201);
    expect((await send("", stays)).body.bookings).toHaveLength(2);
    const { imports } = (await send("")).body;
    expect(imports.map((each: { kind: string }) => each.kind)).toEqual(["bookings", "rooms"]);
    const kept = (await send(`/${imports[0].id}`)).body;
    expect(kept).toMatchObject({ content: STAYS, fileName: "export.csv" });
    expect(kept.added.guests).toEqual(["Gil, Ana", "Rui Paz"]);

    // The same file again adds nothing, and is still on record.
    expect((await send("", stays)).body.bookings).toEqual([]);
    expect((await send("")).body.imports).toHaveLength(3);

    await app.get(ImportsService).purge(new Date("2999-01-01"));
    expect((await send(`/${imports[0].id}`)).body).toMatchObject({ content: null, added: {} });
  });

  it("adds nothing, and records nothing, when something is wrong", async () => {
    const { send } = await setUp();
    const noRoom = await send("", stays);
    expect(noRoom.status).toBe(422);
    const bad = file("Name,Email\nAna,not-an-email\n", "guests", { name: "Name", email: "Email" });
    expect((await send("/preview", bad)).body.problems[0]).toMatch(/^Line 2\. email/);
    expect((await send("", bad)).status).toBe(422);
    expect((await send("/preview", file(ROOMS, "rooms", {}))).body.code).toBe("columnsMissing");
    expect((await send("/preview", file("a,b\n", "guests", {}))).body.code).toBe("emptyFile");
    const long = file(`name\n${"Ana\n".repeat(201)}`, "guests", { name: "name" });
    expect((await send("/preview", long)).body.code).toBe("tooManyRows");
    expect((await send("")).body.imports).toEqual([]);
    expect((await send("/00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("is for the hotel's managers only", async () => {
    const { send, base, person } = await setUp();
    expect((await new Browser().request(base)).status).toBe(401);
    const clerk = await person("rui@example.com", "reception");
    for (const path of ["", "/00000000-0000-4000-8000-000000000000"]) {
      expect((await send(path, undefined, clerk)).status).toBe(403);
    }
    for (const path of ["", "/preview", "/suggest"]) {
      expect((await send(path, rooms, clerk)).status).toBe(403);
    }
    const manager = await person("eva@example.com", "manager");
    expect((await send("", rooms, manager)).status).toBe(201);
  });

  it("asks the model about headers and shapes, never the data", async () => {
    const model = app.get(ModelClient);
    vi.spyOn(model, "ready", "get").mockReturnValue(true);
    const asked = vi.spyOn(model, "complete").mockResolvedValue({
      model: "test",
      stop: "tool_use",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
      content: [
        {
          type: "tool_use",
          id: "1",
          name: "map_columns",
          input: { kind: "guests", mapping: { name: "Guest", email: "Nope", other: "Room" } },
        },
      ],
    });
    const { send } = await setUp();
    const { body } = await send("/suggest", { fileName: "s.csv", content: STAYS });
    expect(body).toMatchObject({ by: "ai", kind: "guests", mapping: { name: "Guest" } });
    expect(Object.keys(body.mapping)).toEqual(["name"]);
    const seen = JSON.stringify(asked.mock.calls[0]?.[0].messages);
    expect(seen).not.toMatch(/Ana|Rui|example\.com/);
  });
});

describe("reading a file", () => {
  it("takes quotes, tabs and a byte order mark", () => {
    expect(parseCsv('\uFEFFa\tb\r\n"x ""y"""\t"1\n2"\r\n\r\n')).toEqual({
      columns: ["a", "b"],
      rows: [['x "y"', "1\n2"]],
    });
  });

  it("reads money and dates as other systems write them", () => {
    const { input } = toRecords(
      "bookings",
      { name: "n", room: "r", checkIn: "i", checkOut: "o", price: "p" },
      ["n", "r", "i", "o", "p"],
      [["Ana", "1", "12/30/2099", "12/31/2099", "1.234,50 €"]],
      "2027-01-01",
    );
    expect(input.bookings[0]).toMatchObject({
      checkIn: "2099-12-30",
      checkOut: "2099-12-31",
      price: 1234.5,
      status: "confirmed",
    });
  });

  it("guesses from headers, and hides what values say", () => {
    expect(byNames(["Nombre", "Correo"])).toEqual({
      kind: "guests",
      mapping: { name: "Nombre", email: "Correo" },
    });
    expect(shapeOf("Ana 12")).toBe("Aaa 99");
  });
});
