import type { T } from "@/lib/i18n";
import { locale } from "@/lib/locale";
export type Guest = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  country: string | null;
  document: string | null;
};
export type Booking = {
  id: string;
  guestId: string;
  roomId: string;
  checkIn: string;
  checkOut: string;
  price: number | null;
  status: "confirmed" | "checked_in" | "checked_out" | "cancelled" | "no_show";
};
export type Desk = {
  name: string;
  currency: string;
  /** Today where the hotel is: the first day a stay can be taken by hand. */
  today: string;
  guests: Guest[];
  rooms: {
    id: string;
    number: string;
    floor: number | null;
    category: string;
    price: number | null;
  }[];
  bookings: Booking[];
};

/** What the server says about the confirmation email of a new booking. */
export const booked = (answer: unknown, t: T) => {
  const mail = (answer as { confirmation?: { to: string; sent: boolean } } | undefined)
    ?.confirmation;
  if (!mail) return t("bookings.bookingAdded");
  return mail.sent
    ? t("bookings.bookingAddedConfirmationSentTo", { to: mail.to })
    : t("bookings.bookingAddedButTheConfirmation");
};

export const METHODS = {
  cash: "bookings.cash",
  card: "bookings.card",
  transfer: "bookings.bankTransfer",
} as const;

export type Charge = { id: string; description: string; amount: number };
export type Payment = {
  id: string;
  method: keyof typeof METHODS;
  amount: number;
  reference: string | null;
};
export type Account = {
  name: string;
  currency: string;
  /** Money back and lines taken off are a manager's. */
  canManage: boolean;
  today: string;
  guest: string;
  room: string;
  checkIn: string;
  checkOut: string;
  price: number | null;
  status: Booking["status"];
  nights: number;
  charges: Charge[];
  payments: Payment[];
  total: number;
  paid: number;
  balance: number;
};

export const STATUS = {
  confirmed: "bookings.confirmed",
  checked_in: "bookings.checkedIn",
  checked_out: "bookings.checkedOut",
  cancelled: "bookings.cancelled",
  no_show: "bookings.noShow",
} as const;

/** The color of each state: the same everywhere a stay is shown. */
export const STATUS_TONE = {
  confirmed: "action",
  checked_in: "occupied",
  checked_out: "neutral",
  cancelled: "danger",
  no_show: "leave",
} as const;

/** Booked or in the house: only these keep a room. */
export const isLive = (status: Booking["status"]) =>
  status === "confirmed" || status === "checked_in";

/** Never happened: cancelled, or nobody came. */
export const isOff = (status: Booking["status"]) => status === "cancelled" || status === "no_show";

/** A date of a stay, such as "1 Mar 2027", whatever the viewer's timezone. */
export const day = (date: string) =>
  new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(date),
  );

export const nextDay = (date: string) =>
  new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);

/** An empty field means there is nothing to keep. */
export const orNothing = (typed: FormDataEntryValue | undefined) => String(typed ?? "") || null;
