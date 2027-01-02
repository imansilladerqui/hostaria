import { dayIn, type Language, moneyIn, textsIn } from "../../../kernel/mail/language.js";
import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";
import texts from "./texts.json" with { type: "json" };

/** To the guest, once the hotel takes their booking. */
export const bookingConfirmationMail = (input: {
  to: string;
  name: string;
  hotel: string;
  city: string;
  room: string;
  category: string;
  checkIn: string;
  checkOut: string;
  price: number | null;
  currency: string;
  code: string;
  /** Something the reader can do about the stay, such as checking in online. */
  action?: { link: string; button: string };
  language: Language;
}): Mail => {
  const t = textsIn(texts, input.language);
  const day = (date: string) => dayIn(input.language, date);
  const money = (amount: number) => moneyIn(input.language, input.currency, amount);
  const nights = (Date.parse(input.checkOut) - Date.parse(input.checkIn)) / 86_400_000;
  const stay = t(nights === 1 ? "night" : "nights", { count: nights });
  return {
    kind: "booking",
    to: input.to,
    subject: t("bookingSubject", { hotel: input.hotel }),
    ...renderMail(
      {
        preheader: t("bookingPreheader", { stay, day: day(input.checkIn) }),
        title: t("bookingTitle"),
        paragraphs: [
          t("hi", { name: input.name }),
          t("bookingLine", { hotel: input.hotel, city: input.city }),
        ],
        period: [
          [t("checkIn"), day(input.checkIn)],
          [t("checkOut"), day(input.checkOut)],
        ],
        details: {
          rows: [
            [t("bookingCode"), input.code],
            [t("room"), `${input.room} (${input.category})`],
            [t("stay"), stay],
            ...(input.price === null
              ? []
              : [[t("perNight"), money(input.price)] as [string, string]]),
          ],
          ...(input.price === null
            ? {}
            : { total: [t("total"), money(input.price * nights)] as [string, string] }),
        },
        ...(input.action ? { action: input.action } : {}),
        footnote: t("bookingFootnote", { hotel: input.hotel }),
      },
      input.language,
    ),
  };
};
