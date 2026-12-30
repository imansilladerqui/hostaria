import type { IsoDate } from "@hostaria/shared";
import type { MailMessage } from "../mail/mailClient.js";
import { layout } from "../mail/mailLayout.js";
import { escapeHtml } from "../mail/mailStyle.js";

const day = (date: IsoDate, locale: string) =>
  new Date(date).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: "UTC" });

/**
 * El correo de check-in online: la invitación, o el recordatorio del día antes. La reserva no
 * dice en qué idioma habla el huésped: va en español y en inglés.
 */
export const checkinMail = (input: {
  to: string;
  link: string;
  hotelName: string;
  guestName: string;
  checkIn: IsoDate;
  reminder: boolean;
}): MailMessage => {
  const { hotelName, guestName, checkIn, reminder } = input;
  const title = reminder ? "Mañana te esperamos" : "Haz tu check-in antes de llegar";
  const paragraphs = [
    `Hola, ${guestName}:`,
    reminder
      ? `Mañana, ${day(checkIn, "es-ES")}, llegas a ${hotelName} y aún faltan tus datos. Déjalos ahora y en recepción solo comprobaremos tu documento.`
      : `El ${day(checkIn, "es-ES")} llegas a ${hotelName}. Deja ahora tus datos y los de quien viaja contigo: en recepción solo comprobaremos tu documento. Son dos minutos.`,
    reminder
      ? `In English: you arrive tomorrow and we still need your details. Use the button to check in online.`
      : `In English: you arrive on ${day(checkIn, "en-GB")}. Use the button to check in online before you get here.`,
  ];
  const footnote =
    "Este enlace es de tu reserva: no lo reenvíes. This link belongs to your booking: please don’t forward it.";
  return {
    to: input.to,
    fromName: hotelName,
    subject: reminder
      ? `Recordatorio: tu check-in en ${hotelName}`
      : `Tu check-in online en ${hotelName}`,
    html: layout({
      preheader: escapeHtml(`${title} · Online check-in`),
      title: escapeHtml(title),
      paragraphs: paragraphs.map(escapeHtml),
      link: input.link,
      button: "Hacer el check-in · Check in",
      fallback: "¿El botón no funciona? Copia este enlace · Button not working? Copy this link:",
      footnote,
    }),
    text: `${paragraphs.join("\n\n")}\n\n${input.link}\n\n${footnote}`,
  };
};
