import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { guestLanguage } from "../src/kernel/mail/language.js";
import {
  createMailClient,
  LocalMailClient,
  MAIL_LIMITS,
  MissingMailClient,
  ResendMailClient,
} from "../src/kernel/mail/mailClient.js";
import { checkinMail } from "../src/modules/checkin/mails.js";
import { adminInvitationMail } from "../src/modules/platform/mails/adminInvitation.js";

/** A local server standing in for Resend: what really goes over the network. */
let status = 200;
let received: { path?: string; authorization?: string; body: Record<string, unknown> } | undefined;
const server = createServer((request, response) => {
  let raw = "";
  request.on("data", (chunk) => {
    raw += chunk;
  });
  request.on("end", () => {
    const { authorization } = request.headers;
    received = { path: request.url, authorization, body: JSON.parse(raw) };
    response.writeHead(status).end("{}");
  });
});
let client: ResendMailClient;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  client = new ResendMailClient("test-key", "hello@example.com", `http://127.0.0.1:${port}`);
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const mail = adminInvitationMail({
  to: "john@example.com",
  name: "<script>John</script>",
  inviterName: "Jane",
  link: "https://example.com/invitation#abc",
  language: "en",
});

describe("mail through Resend", () => {
  it("sends the message with the key", async () => {
    await client.send(mail);
    expect(received).toMatchObject({
      path: "/emails",
      authorization: "Bearer test-key",
      body: { from: "hostar.ia <hello@example.com>", to: ["john@example.com"] },
    });
  });

  it("attaches the pictures the message shows", async () => {
    const images = [{ id: "code", filename: "code.png", content: "aGk=" }];
    await client.send({ ...mail, to: "pictures@example.com", images });
    expect(received?.body.attachments).toEqual([
      { content: "aGk=", filename: "code.png", content_id: "code" },
    ]);
  });

  it("stops filling one inbox, whatever the letter case", async () => {
    received = undefined;
    const to = { ...mail, to: "full@example.com" };
    for (let sent = 0; sent < MAIL_LIMITS.invitation; sent++) await client.send(to);
    await expect(client.send({ ...to, to: "Full@example.com" })).rejects.toMatchObject({
      status: 429,
    });
    await expect(client.send(mail)).resolves.toEqual({});
  });

  it("counts each kind apart", async () => {
    const reset = { ...mail, kind: "reset" as const, to: "busy@example.com" };
    for (let sent = 0; sent < MAIL_LIMITS.reset; sent++) await client.send(reset);
    await expect(client.send(reset)).rejects.toMatchObject({ status: 429 });
    for (let sent = 0; sent <= MAIL_LIMITS.invitation; sent++) {
      await expect(client.send({ ...reset, kind: "booking" })).resolves.toEqual({});
    }
  });

  it("escapes what people typed", () => {
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
  });

  it("fails without giving away the provider's reason", async () => {
    status = 403;
    await expect(client.send(mail)).rejects.toMatchObject({ status: 502 });
  });
});

describe("which mail service is used", () => {
  const key = { RESEND_API_KEY: "test-key", MAIL_FROM: "hello@example.com" };

  it.each([
    [{ ...key, PUBLIC_URL: "https://hostar.example" }, ResendMailClient],
    [{ PUBLIC_URL: "http://hostaria.localhost:3100" }, LocalMailClient],
    [{ RESEND_API_KEY: "test-key", PUBLIC_URL: "http://localhost:3100" }, LocalMailClient],
    [{ PUBLIC_URL: "https://hostar.example" }, MissingMailClient],
    [{ PUBLIC_URL: "https://localhost.example" }, MissingMailClient],
  ])("%o", (env, expected) => {
    expect(createMailClient(env)).toBeInstanceOf(expected);
  });
});

describe("the language of a mail", () => {
  it.each([
    ["Argentina", "Europe/London", "es"],
    ["Germany", "Europe/Madrid", "en"],
    [null, "Europe/Madrid", "es"],
    [null, "Europe/London", "en"],
  ])("a guest from %s at a hotel in %s reads it in %s", (country, timezone, language) => {
    expect(guestLanguage(country, timezone)).toBe(language);
  });

  it("writes the whole message in it", () => {
    const mail = checkinMail("invite", {
      to: "ana@example.com",
      name: "Ana",
      hotel: "Hotel Mar",
      checkIn: "2027-01-02",
      checkOut: "2027-01-05",
      code: "ABC123",
      link: "https://hotel.example/checkin#t",
      language: "es",
    });
    expect(mail.subject).toBe("Haz tu check-in online para Hotel Mar");
    expect(mail.text).toContain("Hola, Ana:");
    expect(mail.text).toContain("sábado");
    expect(mail.html).toContain('<html lang="es">');
    expect(mail.html).toContain("Si el botón no funciona");
  });
});
