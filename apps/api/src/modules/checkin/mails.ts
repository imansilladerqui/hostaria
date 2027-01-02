import { dayIn, type Language, textsIn } from "../../kernel/mail/language.js";
import { renderMail } from "../../kernel/mail/layout.js";
import type { Mail } from "../../kernel/mail/mailClient.js";
import texts from "./mailTexts.json" with { type: "json" };

export type Invitation = "invite" | "reminder";

const COPY = {
  invite: { subject: "inviteSubject", title: "inviteTitle", line: "inviteLine" },
  reminder: { subject: "reminderSubject", title: "reminderTitle", line: "reminderLine" },
} as const;

type Stay = {
  to: string;
  name: string;
  hotel: string;
  checkIn: string;
  checkOut: string;
  code: string;
  language: Language;
};

const framed = (input: Stay) => {
  const t = textsIn(texts, input.language);
  return {
    t,
    hi: t("hi", { name: input.name }),
    period: [
      [t("checkIn"), dayIn(input.language, input.checkIn)],
      [t("checkOut"), dayIn(input.language, input.checkOut)],
    ] satisfies [unknown, unknown] as [[string, string], [string, string]],
    details: { rows: [[t("bookingCode"), input.code] as [string, string]] },
  };
};

/** To the guest: the link to their own check-in. */
export const checkinMail = (kind: Invitation, input: Stay & { link: string }): Mail => {
  const { t, hi, period, details } = framed(input);
  const copy = COPY[kind];
  return {
    kind: "booking",
    to: input.to,
    subject: t(copy.subject, { hotel: input.hotel }),
    ...renderMail(
      {
        preheader: t(copy.line),
        title: t(copy.title),
        paragraphs: [hi, t(copy.line)],
        period,
        details,
        action: { link: input.link, button: t("button") },
        footnote: t("linkFootnote", { hotel: input.hotel }),
      },
      input.language,
    ),
  };
};

/** To the guest, once their details are in: what they show on arrival. */
export const checkinDoneMail = (
  /** `qr` is a PNG in base64. */
  input: Stay & { qr: string },
): Mail => {
  const { t, hi, period, details } = framed(input);
  return {
    kind: "booking",
    to: input.to,
    subject: t("doneSubject", { hotel: input.hotel }),
    ...renderMail(
      {
        preheader: t("donePreheader"),
        title: t("doneTitle"),
        paragraphs: [hi, t("doneLine")],
        period,
        details,
        image: { id: "checkin-qr", alt: t("qrAlt"), caption: t("qrCaption") },
        footnote: t("sentFor", { hotel: input.hotel }),
      },
      input.language,
    ),
    images: [{ id: "checkin-qr", filename: "check-in.png", content: input.qr }],
  };
};
