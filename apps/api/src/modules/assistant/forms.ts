import { z } from "zod";

/**
 * The tools only this chat has: each puts a form on the screen, filled with what was said. The
 * person completes it and sends it as from its own screen; the model writes nothing.
 */
const booking = z.object({
  guest: z.string().max(120).optional().describe("Full name of whoever the booking is for"),
  room: z.string().max(10).optional().describe("Room number"),
  checkIn: z.iso.date().optional().describe("Arrival, YYYY-MM-DD"),
  checkOut: z.iso.date().optional().describe("Departure, YYYY-MM-DD"),
  email: z.string().max(254).optional(),
  phone: z.string().max(40).optional(),
});

const checkIn = z.object({
  bookingId: z.uuid().describe("From find_bookings"),
  email: z.string().max(254).optional(),
  phone: z.string().max(40).optional(),
  country: z.string().max(60).optional().describe("Country of residence"),
  document: z.string().max(40).optional().describe("Identity document number"),
});

const memory = z.object({
  note: z.string().min(3).max(300).describe("What to remember, in their words and language"),
});

export type Form =
  | ({ kind: "memory" } & z.infer<typeof memory>)
  | ({ kind: "booking" } & z.infer<typeof booking>)
  | ({ kind: "checkIn" } & z.infer<typeof checkIn>);

/** A form still on the screen: what is said next may be for it. Never its typed values. */
export const openFormSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("booking") }),
  z.object({ kind: z.literal("checkIn"), bookingId: z.uuid() }),
]);
export type OpenForm = z.infer<typeof openFormSchema>;

export const openNotice = (form: OpenForm) =>
  form.kind === "booking"
    ? " A booking form is open below the chat, not sent yet. When they give values for it, call open_booking_form with only the new ones: they go into that same form."
    : ` The check-in form of booking ${form.bookingId} is open below the chat, not sent yet. When they give values for it, call open_checkin_form with that bookingId and only the new ones: they go into that same form.`;

const define = <Name extends string>(name: Name, description: string, input: z.ZodType) => ({
  name,
  description,
  input,
  inputSchema: z.toJSONSchema(input, { io: "input" }),
});

export const FORM_TOOLS = [
  define(
    "open_booking_form",
    "Shows a booking form below the chat, filled with what you pass. Call it as soon as someone wants to book, with only what they said, even nothing: they fill in the rest there.",
    booking,
  ),
  define(
    "open_checkin_form",
    "Shows the check-in form of a booking below the chat. Call it as soon as someone wants to check a guest in: it already holds what is on record, and they complete the rest there. Only for the booking of the guest they named. If that guest cannot check in today, say why and open nothing: never open another guest's.",
    checkIn,
  ),
  define(
    "open_memory_form",
    "Shows what would be remembered about this person, to confirm. Call it when they ask you to remember something, or to always or never do something for them. Only their own preferences: nothing about a guest.",
    memory,
  ),
];

/** Done by a form here, where an outside assistant proposes it. */
export const REPLACED = ["check_in_guest"];
