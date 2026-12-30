import { Global, Module } from "@nestjs/common";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";

export interface MailMessage {
  to: string;
  /** El nombre que ve quien lo recibe. La dirección sale de MAIL_FROM. */
  fromName: string;
  subject: string;
  html: string;
  /** La versión en texto: muchos filtros de spam desconfían de un correo solo HTML. */
  text: string;
}

/**
 * El contrato con el proveedor de correo (hoy, Resend). Como con SES o Channex, el resto
 * de la app solo conoce esta interfaz: cambiar de proveedor es escribir otra clase, nada más.
 */
export interface MailClient {
  send(message: MailMessage): Promise<void>;
}

export const MAIL_CLIENT = Symbol("MAIL_CLIENT");

/** Resend (resend.com): una llamada a su API por correo. */
export class ResendMailClient implements MailClient {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly baseUrl = "https://api.resend.com",
  ) {}

  async send(message: MailMessage): Promise<void> {
    await this.post("/emails", this.payload(message));
  }

  private payload(message: MailMessage) {
    return {
      from: `${message.fromName} <${this.from}>`,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    };
  }

  private async post(path: string, body: unknown) {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      // El motivo de Resend (dominio sin verificar, clave mala…) va al log, no a la pantalla.
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      throw new Error(`Resend respondió ${response.status}: ${body?.message ?? "sin detalle"}`);
    }
  }
}

/** Sin RESEND_API_KEY: enviar falla con un motivo claro, en vez de fingir que el correo salió. */
class MissingMailClient implements MailClient {
  async send(): Promise<void> {
    throw new Error("No hay proveedor de correo configurado (falta RESEND_API_KEY)");
  }
}

@Global()
@Module({
  providers: [
    {
      provide: MAIL_CLIENT,
      inject: [ENV],
      useFactory: (env: Env): MailClient =>
        env.RESEND_API_KEY
          ? new ResendMailClient(env.RESEND_API_KEY, env.MAIL_FROM)
          : new MissingMailClient(),
    },
  ],
  exports: [MAIL_CLIENT],
})
export class MailModule {}
