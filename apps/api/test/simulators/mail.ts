import type { MailClient, MailMessage } from "../../src/mail/mailClient.js";

/**
 * Solo para los tests: guarda en memoria los correos que «salen», para leer el enlace de una
 * invitación sin proveedor de correo. La app no lo conoce (ver `testApp.ts`).
 */
export class SimulatedMailClient implements MailClient {
  readonly outbox: MailMessage[] = [];

  async send(message: MailMessage) {
    this.outbox.push(message);
    if (this.outbox.length > 50) this.outbox.shift();
  }

  /** Los lotes que «salen». Con `failing`, el proveedor los rechaza. */
  failing = false;
}
