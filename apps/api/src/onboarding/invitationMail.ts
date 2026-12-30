import type { Role } from "@hostaria/shared";
import { BadGatewayException, Inject, Injectable, Logger } from "@nestjs/common";
import { apiError } from "../common/apiError.js";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { MAIL_CLIENT, type MailClient, type MailMessage } from "../mail/mailClient.js";
import { layout } from "../mail/mailLayout.js";
import { escapeHtml } from "../mail/mailStyle.js";
import { PlatformSettingsService } from "../platform/platformSettings.service.js";

const ROLE_NAMES: Record<Role, string> = {
  owner: "dirección",
  reception: "recepción",
  housekeeping: "limpieza",
};

const dateEs = (date: Date) =>
  date.toLocaleDateString("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" });

export const hotelInviteMail = (input: {
  to: string;
  link: string;
  expiresAt: Date;
  fromName: string;
  message: string;
}): MailMessage => {
  const intro = "Ya puedes dar de alta tu hotel en hostar.ia, la IA que te ayuda con tu hotel.";
  const steps = `Con este enlace creas tu cuenta y tu hotel, y en una tarde dejas listas las habitaciones, los precios y tus reservas actuales. Caduca el ${dateEs(input.expiresAt)}.`;
  const paragraphs = [intro, ...(input.message ? [input.message] : []), steps];
  return {
    to: input.to,
    fromName: input.fromName,
    subject: "Tu enlace de alta en hostar.ia",
    html: layout({
      preheader: `Tu enlace caduca el ${dateEs(input.expiresAt)}.`,
      title: "Tu hotel, listo en una tarde",
      paragraphs: paragraphs.map(escapeHtml),
      link: input.link,
      button: "Dar de alta mi hotel",
    }),
    text: `${paragraphs.join("\n\n")}\n\n${input.link}\n\nEl enlace es personal y sirve una sola vez.`,
  };
};

/**
 * «No por ahora»: la respuesta a quien pidió el alta y no encaja todavía. Amable y en su idioma,
 * con el motivo si quien descarta lo escribió. Sin enlace: no hay nada que hacer con él.
 */
const declineMail = (input: {
  to: string;
  fromName: string;
  name: string;
  hotelName: string;
  reason: string;
  locale: "es" | "en";
}): MailMessage => {
  const en = input.locale === "en";
  const paragraphs = en
    ? [
        `Hi ${input.name},`,
        `Thank you for asking to bring ${input.hotelName} to hostar.ia. We've read your request carefully and, for now, we can't give you access.`,
        ...(input.reason ? [input.reason] : []),
        "We'll keep your details in case that changes. If you have any questions, just reply to this email.",
      ]
    : [
        `Hola, ${input.name}:`,
        `Gracias por pedir el alta de ${input.hotelName} en hostar.ia. Hemos leído tu solicitud con atención y, por ahora, no podemos darte acceso.`,
        ...(input.reason ? [input.reason] : []),
        "Guardamos tus datos por si eso cambia. Si tienes cualquier duda, responde a este correo.",
      ];
  const title = en ? "About your request" : "Sobre tu solicitud";
  return {
    to: input.to,
    fromName: input.fromName,
    subject: en ? "Your hostar.ia request" : "Tu solicitud de alta en hostar.ia",
    html: layout({
      preheader: escapeHtml(en ? `About ${input.hotelName}` : `Sobre ${input.hotelName}`),
      title,
      paragraphs: paragraphs.map(escapeHtml),
      lang: input.locale,
    }),
    text: paragraphs.join("\n\n"),
  };
};

export const teamInviteMail = (input: {
  to: string;
  link: string;
  expiresAt: Date;
  fromName: string;
  hotelName: string;
  inviterName: string;
  role: Role;
}): MailMessage => {
  const paragraphs = [
    `${input.inviterName} te invita al equipo de ${input.hotelName} en hostar.ia, como ${ROLE_NAMES[input.role]}.`,
    `Crea tu acceso con este enlace antes del ${dateEs(input.expiresAt)}. Si ya tienes cuenta en hostar.ia, entra con tu contraseña de siempre.`,
  ];
  return {
    to: input.to,
    fromName: input.fromName,
    subject: `Te invitan a ${input.hotelName} en hostar.ia`,
    html: layout({
      preheader: escapeHtml(`${input.inviterName} te invita al equipo de ${input.hotelName}.`),
      title: escapeHtml(`Te esperan en ${input.hotelName}`),
      paragraphs: paragraphs.map(escapeHtml),
      link: input.link,
      button: "Unirme al equipo",
    }),
    text: `${paragraphs.join("\n\n")}\n\n${input.link}\n\nEl enlace es personal y sirve una sola vez.`,
  };
};

/** Monta el enlace y manda el correo. Si el proveedor falla, 502: quien llama deshace el enlace. */
@Injectable()
export class InvitationMailer {
  private readonly logger = new Logger(InvitationMailer.name);

  constructor(
    @Inject(MAIL_CLIENT) private readonly mail: MailClient,
    @Inject(ENV) private readonly env: Env,
    private readonly settings: PlatformSettingsService,
  ) {}

  /** El token va detrás de «#»: esa parte de la URL el navegador no la manda a ningún servidor. */
  link(token: string) {
    return `${this.env.WEB_ORIGIN}/alta#${token}`;
  }

  async hotel(to: string, token: string, expiresAt: Date) {
    const { mailFromName, inviteMessage } = await this.settings.get();
    await this.send(
      hotelInviteMail({
        to,
        link: this.link(token),
        expiresAt,
        fromName: mailFromName,
        message: inviteMessage,
      }),
    );
  }

  async team(
    to: string,
    token: string,
    expiresAt: Date,
    details: { hotelName: string; inviterName: string; role: Role },
  ) {
    const { mailFromName } = await this.settings.get();
    await this.send(
      teamInviteMail({ to, link: this.link(token), expiresAt, fromName: mailFromName, ...details }),
    );
  }

  async decline(input: {
    to: string;
    name: string;
    hotelName: string;
    reason: string;
    locale: "es" | "en";
  }) {
    const { mailFromName } = await this.settings.get();
    await this.send(declineMail({ ...input, fromName: mailFromName }));
  }

  private async send(message: MailMessage) {
    try {
      await this.mail.send(message);
    } catch (error) {
      // Quien invita ve «no se pudo enviar»; el motivo del proveedor, solo aquí.
      this.logger.warn(`Correo sin enviar: ${(error as Error).message}`);
      throw new BadGatewayException(
        apiError("mailFailed", "No se pudo enviar el correo. Inténtalo de nuevo en un rato"),
      );
    }
  }
}
