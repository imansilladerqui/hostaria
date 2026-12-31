import { z } from "zod";
import { floor, price, text } from "./room.js";
import { BOOKING_STATUSES, PAYMENT_METHODS } from "./schema.js";

const optional = (max: number) => text(max).nullable().default(null);
const email = z
  .email()
  .max(254)
  .transform((value) => value.toLowerCase())
  .nullable()
  .default(null);

export const guestSchema = z.object({
  name: text(120),
  email,
  phone: optional(40),
  country: optional(60),
  document: optional(40),
});

const MAX_NIGHTS = 365;
const nights = (stay: { checkIn: string; checkOut: string }) =>
  (Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / 86_400_000;
const validStay = (stay: { checkIn: string; checkOut: string }) =>
  nights(stay) >= 1 && nights(stay) <= MAX_NIGHTS;
const STAY = { message: "Check-out must be after check-in", path: ["checkOut"] };

const amount = price.unwrap();
export const chargeSchema = z.object({ description: text(120), amount });
const payment = z.object({
  method: z.enum(PAYMENT_METHODS),
  // Below zero, money given back to the guest.
  amount: z
    .number()
    .min(-1_000_000)
    .max(1_000_000)
    .multipleOf(0.01)
    .refine((value) => value !== 0, "An amount cannot be zero"),
  reference: text(60).nullable().default(null),
});
/** Taken at the desk: a card payment is confirmed with the terminal's ticket number. */
export const paymentSchema = payment.refine((paid) => paid.method !== "card" || paid.reference, {
  path: ["reference"],
  message: "A card payment needs its ticket number",
});
/** A longer stay keeps its room and price: only the day it ends changes. */
export const extendSchema = z.object({ checkOut: z.iso.date() });

/** At the desk the guest is in front: nothing is left for later. */
export const checkInSchema = guestSchema.extend({
  email: guestSchema.shape.email.unwrap().unwrap(),
  phone: text(40),
  country: text(60),
  document: text(40),
});

const stay = {
  checkIn: z.iso.date(),
  checkOut: z.iso.date(),
  /** Without one, the room's price of today. */
  price: price.default(null),
};
/** What another system's booking already carries. By hand, these come from check-in and check-out. */
const history = {
  status: z.enum(BOOKING_STATUSES).default("confirmed"),
  charges: z.array(chargeSchema).max(50).default([]),
  // Another system may not have kept the ticket numbers.
  payments: z.array(payment).max(50).default([]),
};

export const bookingSchema = z
  .object({ guestId: z.uuid(), roomId: z.uuid(), ...stay })
  .refine(validStay, STAY);

/** As many records as one request can carry: more is sent in several. */
const MANY = 200;

/**
 * Records that point at each other by what people call them (a category's name, a room's number),
 * which is how another system's files have them. This is how an AI adds things.
 */
export const recordsSchema = z.object({
  categories: z
    .array(z.object({ name: text(60), price: price.default(null) }))
    .max(MANY)
    .default([]),
  rooms: z
    .array(z.object({ number: text(10), floor, category: text(60), price: price.default(null) }))
    .max(MANY)
    .default([]),
  guests: z.array(guestSchema).max(MANY).default([]),
  bookings: z
    .array(
      z.object({ guest: guestSchema, room: text(10), ...stay, ...history }).refine(validStay, STAY),
    )
    .max(MANY)
    .default([]),
});

export type GuestInput = z.infer<typeof guestSchema>;
export type BookingInput = z.infer<typeof bookingSchema>;
export const moveSchema = z.object({ roomId: z.uuid() });
export type MoveInput = z.infer<typeof moveSchema>;
export type ChargeInput = z.infer<typeof chargeSchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
export type ExtendInput = z.infer<typeof extendSchema>;
export type CheckInInput = z.infer<typeof checkInSchema>;
export type RecordsInput = z.infer<typeof recordsSchema>;
