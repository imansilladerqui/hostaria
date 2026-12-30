import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ResendMailClient } from "../src/mail/mailClient.js";

/**
 * El cliente de Resend contra un servidor HTTP local que hace de Resend: comprueba lo que se le
 * manda de verdad por la red (cabeceras y cuerpo, con la forma de la API de Resend).
 */
describe("correo con Resend", () => {
  let server: Server;
  let baseUrl: string;
  let received: { path?: string; headers: IncomingMessage["headers"]; body: unknown } | null = null;
  let status = 200;

  beforeAll(async () => {
    server = createServer((request, response) => {
      let raw = "";
      request.on("data", (chunk) => {
        raw += chunk;
      });
      request.on("end", () => {
        received = { path: request.url, headers: request.headers, body: JSON.parse(raw) };
        response.writeHead(status, { "content-type": "application/json" });
        response.end(
          status < 300
            ? JSON.stringify({ id: "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794" })
            : JSON.stringify({
                statusCode: 403,
                name: "validation_error",
                message: "The domain is not verified",
              }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const message = {
    to: "marta@hotel.test",
    fromName: "hostar.ia",
    subject: "Tu alta",
    html: "<p>Hola</p>",
    text: "Hola",
  };

  it("manda la clave en la cabecera y el correo con la forma de Resend", async () => {
    status = 200;
    await new ResendMailClient("re_clave_de_prueba_0000", "altas@hostar.test", baseUrl).send(
      message,
    );
    expect(received?.headers.authorization).toBe("Bearer re_clave_de_prueba_0000");
    expect(received?.body).toEqual({
      from: "hostar.ia <altas@hostar.test>",
      to: ["marta@hotel.test"],
      subject: "Tu alta",
      html: "<p>Hola</p>",
      text: "Hola",
    });
  });

  it("si Resend lo rechaza, falla con su motivo (para el log)", async () => {
    status = 403;
    await expect(
      new ResendMailClient("re_clave_de_prueba_0000", "altas@hostar.test", baseUrl).send(message),
    ).rejects.toThrow("Resend respondió 403: The domain is not verified");
  });
});
