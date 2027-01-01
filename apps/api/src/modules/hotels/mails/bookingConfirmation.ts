import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";

const DAY = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" });
const day = (date: string) => DAY.format(new Date(date));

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
}): Mail => {
  const nights = (Date.parse(input.checkOut) - Date.parse(input.checkIn)) / 86_400_000;
  const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: input.currency });
  const stay = `${nights} ${nights === 1 ? "night" : "nights"}`;
  return {
    kind: "booking",
    to: input.to,
    subject: `Your booking at ${input.hotel}`,
    ...renderMail({
      preheader: `${stay} from ${day(input.checkIn)}.`,
      title: "Your booking is confirmed",
      paragraphs: [`Hi ${input.name},`, `${input.hotel}, ${input.city}, is expecting you.`],
      period: [
        ["Check-in", day(input.checkIn)],
        ["Check-out", day(input.checkOut)],
      ],
      details: {
        rows: [
          ["Booking code", input.code],
          ["Room", `${input.room} (${input.category})`],
          ["Stay", stay],
          ...(input.price === null
            ? []
            : [["Price per night", money.format(input.price)] as [string, string]]),
        ],
        ...(input.price === null
          ? {}
          : { total: ["Total", money.format(input.price * nights)] as [string, string] }),
      },
      ...(input.action ? { action: input.action } : {}),
      footnote: `Sent by hostar.ia for ${input.hotel}. To change or cancel, contact the hotel.`,
    }),
  };
};
