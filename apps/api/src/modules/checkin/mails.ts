import { renderMail } from "../../kernel/mail/layout.js";
import type { Mail } from "../../kernel/mail/mailClient.js";

const DAY = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" });
const day = (date: string) => DAY.format(new Date(date));

export type Invitation = "invite" | "reminder";

const COPY = {
  invite: {
    subject: (hotel: string) => `Check in online for ${hotel}`,
    title: "Check in before you arrive",
    line: "Fill in your details now and spend less time at the desk.",
  },
  reminder: {
    subject: (hotel: string) => `You arrive today at ${hotel}: check in online`,
    title: "You arrive today",
    line: "Your online check-in is not done yet. It takes a few minutes.",
  },
};

/** To the guest: the link to their own check-in. */
export const checkinMail = (
  kind: Invitation,
  input: {
    to: string;
    name: string;
    hotel: string;
    checkIn: string;
    checkOut: string;
    code: string;
    link: string;
  },
): Mail => {
  const copy = COPY[kind];
  return {
    kind: "booking",
    to: input.to,
    subject: copy.subject(input.hotel),
    ...renderMail({
      preheader: copy.line,
      title: copy.title,
      paragraphs: [`Hi ${input.name},`, copy.line],
      period: [
        ["Check-in", day(input.checkIn)],
        ["Check-out", day(input.checkOut)],
      ],
      details: { rows: [["Booking code", input.code]] },
      action: { link: input.link, button: "Check in online" },
      footnote: `Sent by hostar.ia for ${input.hotel}. This link is only for your booking: do not forward it.`,
    }),
  };
};

/** To the guest, once their details are in: what they show on arrival. */
export const checkinDoneMail = (input: {
  to: string;
  name: string;
  hotel: string;
  checkIn: string;
  checkOut: string;
  code: string;
  /** A PNG in base64. */
  qr: string;
}): Mail => ({
  kind: "booking",
  to: input.to,
  subject: `Your check-in at ${input.hotel} is done`,
  ...renderMail({
    preheader: "Show this code at the desk when you arrive.",
    title: "Your check-in is done",
    paragraphs: [
      `Hi ${input.name},`,
      "Bring your identity documents: at the desk they are checked and you sign.",
    ],
    period: [
      ["Check-in", day(input.checkIn)],
      ["Check-out", day(input.checkOut)],
    ],
    details: { rows: [["Booking code", input.code]] },
    image: {
      id: "checkin-qr",
      alt: "QR code of your check-in",
      caption: "Show it at the desk and they open your check-in at once.",
    },
    footnote: `Sent by hostar.ia for ${input.hotel}.`,
  }),
  images: [{ id: "checkin-qr", filename: "check-in.png", content: input.qr }],
});
