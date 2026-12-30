import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TurnstileCheck } from "../src/platform/humanCheck.js";

/**
 * La prueba anti-bots contra un servidor HTTP local que hace de Cloudflare: comprueba lo que
 * se le manda de verdad por la red (el formulario de siteverify) y cómo se lee su respuesta.
 */
describe("Turnstile", () => {
  let server: Server;
  let baseUrl: string;
  let received: URLSearchParams | null = null;
  let reply: { status: number; body: unknown } = { status: 200, body: { success: true } };

  beforeAll(async () => {
    server = createServer((request, response) => {
      let raw = "";
      request.on("data", (chunk) => {
        raw += chunk;
      });
      request.on("end", () => {
        received = new URLSearchParams(raw);
        response.writeHead(reply.status, { "content-type": "application/json" });
        response.end(JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const check = () => new TurnstileCheck("secreto-de-prueba-de-turnstile", baseUrl);

  it("manda el secreto, el token y la IP, y da por buena la respuesta de Cloudflare", async () => {
    reply = { status: 200, body: { success: true, "error-codes": [] } };
    await expect(check().verify("token-del-navegador", "203.0.113.7")).resolves.toBe(true);
    expect(received?.get("secret")).toBe("secreto-de-prueba-de-turnstile");
    expect(received?.get("response")).toBe("token-del-navegador");
    expect(received?.get("remoteip")).toBe("203.0.113.7");
  });

  it("sin IP conocida no la manda", async () => {
    reply = { status: 200, body: { success: true } };
    await check().verify("token-del-navegador", "desconocida");
    expect(received?.has("remoteip")).toBe(false);
  });

  it("si Cloudflare dice que no, no pasa", async () => {
    reply = { status: 200, body: { success: false, "error-codes": ["invalid-input-response"] } };
    await expect(check().verify("token-falso", "203.0.113.7")).resolves.toBe(false);
  });

  it("sin token no pregunta a Cloudflare y no pasa", async () => {
    received = null;
    await expect(check().verify(undefined, "203.0.113.7")).resolves.toBe(false);
    expect(received).toBeNull();
  });

  it("si Cloudflare falla, no pasa (mejor reintentar que dejar entrar bots)", async () => {
    reply = { status: 500, body: {} };
    await expect(check().verify("token-del-navegador", "203.0.113.7")).resolves.toBe(false);
  });
});
