import { HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Executor } from "../../kernel/db/client.js";
import type { Actor } from "../../kernel/http/actor.js";
import { guestLanguage } from "../../kernel/mail/language.js";
import { MailClient } from "../../kernel/mail/mailClient.js";
import { ActivityService } from "../activity/index.js";
import {
  type BookingInput,
  type ChargeInput,
  type CheckInInput,
  checkInSchema,
  type ExtendInput,
  type GuestInput,
  type MoveInput,
  type PaymentInput,
} from "./booking.js";
import { fail, HotelsService } from "./hotels.service.js";
import { bookingConfirmationMail } from "./mails/bookingConfirmation.js";
import {
  BOOKING_STATUSES,
  bookings,
  categories,
  charges,
  guests,
  hotels,
  payments,
  rooms,
} from "./schema.js";
import { HotelsDb } from "./scope.js";
import { brokenRule, FOREIGN_KEY, logAction, notFound, OVERLAP } from "./shared.js";
import { StaysService } from "./stays.service.js";

/** Today where the hotel is, as YYYY-MM-DD. */
const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());

/** By hand, a stay starts today or later. Imports keep the dates they bring. */
const assertNotPast = (checkIn: string, timeZone: string) => {
  if (checkIn < todayIn(timeZone)) {
    throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "pastCheckIn", "Check-in cannot be before today");
  }
};

/** A longer list is cut, and says how many there were. */
const MAX_ANSWERED = 60;
const CHECK_IN = "check_in_guest";

const closed = (message: string) => fail(HttpStatus.CONFLICT, "notAllowed", message);

const taken = () =>
  fail(HttpStatus.CONFLICT, "roomTaken", "That room is already booked on those nights");

/**
 * Guests and their stays. This is the work of the front desk: everyone at the hotel may do it.
 */
@Injectable()
export class BookingsService implements OnModuleInit {
  constructor(
    private readonly db: HotelsDb,
    private readonly hotels: HotelsService,
    private readonly activity: ActivityService,
    private readonly mail: MailClient,
    private readonly stays: StaysService,
  ) {}

  onModuleInit() {
    // Permission is checked again at this moment.
    this.activity.onConfirm(CHECK_IN, async (tx, actor, payload) => {
      const hotelId = String(payload.hotelId);
      const { hotel } = await this.hotels.access(actor, hotelId);
      const id = z.uuid().parse(payload.bookingId);
      const input = checkInSchema.parse(JSON.parse(String(payload.records)));
      const done = await this.db.run(
        { hotelId },
        (scoped) => this.writeCheckIn(scoped, hotel, id, input),
        tx,
      );
      if (!done) throw notFound();
      await logAction(this.activity, tx, actor, "booking.checkedIn", {
        hotelId,
        hotel: hotel.name,
        item: done.item,
      });
    });
  }

  /** Stays touching those days, with no contact details: enough to answer a question. */
  async between(actor: Actor, hotelId: string, from: string, to: string) {
    const desk = await this.desk(actor, hotelId, { from, to });
    const guestOf = new Map(desk.guests.map((guest) => [guest.id, guest.name]));
    const roomOf = new Map(desk.rooms.map((room) => [room.id, room]));
    const found = desk.bookings.filter(
      (booking) => booking.checkIn <= to && booking.checkOut >= from,
    );
    return {
      currency: desk.currency,
      total: found.length,
      bookings: found.slice(0, MAX_ANSWERED).map((booking) => ({
        bookingId: booking.id,
        guest: guestOf.get(booking.guestId),
        room: roomOf.get(booking.roomId)?.number,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
        status: booking.status,
        pricePerNight: booking.price,
      })),
    };
  }

  /** Rooms nobody holds on any of those nights. */
  async free(actor: Actor, hotelId: string, checkIn: string, checkOut: string) {
    const desk = await this.desk(actor, hotelId, { from: checkIn, to: checkOut });
    const held = new Set(
      desk.bookings
        .filter(
          (booking) =>
            ["confirmed", "checked_in"].includes(booking.status) &&
            booking.checkIn < checkOut &&
            booking.checkOut > checkIn,
        )
        .map((booking) => booking.roomId),
    );
    const free = desk.rooms.filter((room) => !held.has(room.id));
    return {
      currency: desk.currency,
      total: free.length,
      rooms: free.slice(0, MAX_ANSWERED).map(({ number, floor, category, price }) => ({
        number,
        floor,
        category,
        pricePerNight: price,
      })),
    };
  }

  /** What the desk works with. */
  /** With a range, only the stays touching it and their guests: history grows without end. */
  async desk(actor: Actor, hotelId: string, range?: { from: string; to: string }) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    const wanted = and(
      eq(bookings.hotelId, hotelId),
      range && lte(bookings.checkIn, range.to),
      range && gte(bookings.checkOut, range.from),
    );
    return this.db.run({ hotelId }, async (tx) => ({
      name: hotel.name,
      currency: hotel.currency,
      today: todayIn(hotel.timezone),
      guests: await tx
        .select({
          id: guests.id,
          name: guests.name,
          email: guests.email,
          phone: guests.phone,
          country: guests.country,
          document: guests.document,
        })
        .from(guests)
        .where(
          and(
            eq(guests.hotelId, hotelId),
            range &&
              inArray(guests.id, tx.select({ id: bookings.guestId }).from(bookings).where(wanted)),
          ),
        )
        .orderBy(asc(guests.name)),
      // Each with what a night costs today: its own price, or its category's.
      rooms: await tx
        .select({
          id: rooms.id,
          number: rooms.number,
          floor: rooms.floor,
          category: categories.name,
          price: sql<number | null>`coalesce(${rooms.price}, ${categories.price})`.mapWith(Number),
        })
        .from(rooms)
        .innerJoin(categories, eq(categories.id, rooms.categoryId))
        .where(eq(rooms.hotelId, hotelId))
        .orderBy(asc(rooms.number)),
      bookings: await tx
        .select({
          id: bookings.id,
          guestId: bookings.guestId,
          roomId: bookings.roomId,
          checkIn: bookings.checkIn,
          checkOut: bookings.checkOut,
          price: bookings.price,
          status: bookings.status,
        })
        .from(bookings)
        .where(wanted)
        .orderBy(asc(bookings.checkIn)),
    }));
  }

  addGuest(actor: Actor, hotelId: string, input: GuestInput) {
    return this.change(actor, hotelId, "guest.created", async (tx) => {
      const id = await this.insertGuest(tx, hotelId, input);
      return { id, item: "" };
    });
  }

  updateGuest(actor: Actor, hotelId: string, id: string, input: GuestInput) {
    return this.change(actor, hotelId, "guest.updated", async (tx) => {
      const [done] = await tx
        .update(guests)
        .set(input)
        .where(and(eq(guests.hotelId, hotelId), eq(guests.id, id)))
        .returning({ id: guests.id });
      return done && { ...done, item: "" };
    });
  }

  removeGuest(actor: Actor, hotelId: string, id: string) {
    return this.change(
      actor,
      hotelId,
      "guest.removed",
      async (tx) => {
        const [done] = await tx
          .delete(guests)
          .where(and(eq(guests.hotelId, hotelId), eq(guests.id, id)))
          .returning({ id: guests.id });
        return done && { ...done, item: "" };
      },
      fail(HttpStatus.CONFLICT, "inUse", "A guest with bookings stays on record"),
    );
  }

  async addBooking(actor: Actor, hotelId: string, input: BookingInput) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    assertNotPast(input.checkIn, hotel.timezone);
    const added = await this.change(actor, hotelId, "booking.created", async (tx) => {
      const id = await this.insertBooking(tx, hotelId, input);
      return { id, item: await this.describe(tx, hotelId, id) };
    });
    return { ...added, confirmation: await this.confirm(hotel, added.id) };
  }

  /**
   * Tells the guest, when there is an email to write to. The booking stands even if the message
   * does not leave. Imported bookings never come through here: their guests already know.
   */
  private async confirm(
    hotel: { id: string; name: string; city: string; currency: string },
    bookingId: string,
  ) {
    const [stay] = await this.db.run({ hotelId: hotel.id }, (tx) =>
      tx
        .select({
          name: guests.name,
          email: guests.email,
          room: rooms.number,
          category: categories.name,
          checkIn: bookings.checkIn,
          checkOut: bookings.checkOut,
          price: bookings.price,
          status: bookings.status,
          code: bookings.code,
          country: guests.country,
          timezone: hotels.timezone,
        })
        .from(bookings)
        .innerJoin(hotels, eq(hotels.id, bookings.hotelId))
        .innerJoin(guests, eq(guests.id, bookings.guestId))
        .innerJoin(rooms, eq(rooms.id, bookings.roomId))
        .innerJoin(categories, eq(categories.id, rooms.categoryId))
        .where(and(eq(bookings.hotelId, hotel.id), eq(bookings.id, bookingId))),
    );
    if (!stay?.email || ["cancelled", "no_show", "checked_out"].includes(stay.status)) return;
    const { email: to, status: _, country, timezone, ...details } = stay;
    const action = await this.stays.confirmationAction(hotel.id, bookingId);
    const message = bookingConfirmationMail({
      ...details,
      ...(action ? { action } : {}),
      to,
      hotel: hotel.name,
      city: hotel.city,
      currency: hotel.currency,
      language: guestLanguage(country, timezone),
    });
    try {
      await this.mail.send(message);
      return { to, sent: true };
    } catch {
      // The reason is already in the server log.
      return { to, sent: false };
    }
  }

  async updateBooking(actor: Actor, hotelId: string, id: string, input: BookingInput) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    return this.change(actor, hotelId, "booking.updated", async (tx) => {
      const [before] = await tx
        .select({ checkIn: bookings.checkIn, status: bookings.status })
        .from(bookings)
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)))
        .for("update");
      if (!before) return undefined;
      if (before.status !== "confirmed") {
        throw closed("Only a booking not yet checked in can be changed");
      }
      // A stay already under way keeps its check-in; only moving it is checked.
      if (input.checkIn !== before.checkIn) assertNotPast(input.checkIn, hotel.timezone);
      const price = input.price ?? (await this.priceOf(tx, hotelId, input.roomId));
      const [done] = await tx
        .update(bookings)
        .set({ ...input, price })
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)))
        .returning({ id: bookings.id });
      return done && { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** Bookings are never deleted: a cancelled one frees the room and stays on record. */
  cancelBooking(actor: Actor, hotelId: string, id: string) {
    return this.change(actor, hotelId, "booking.cancelled", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      // With the guest in the house the nights are owed: they leave early instead.
      if (stay.status !== "confirmed")
        throw closed("Only a booking not checked in can be cancelled");
      await this.setStatus(tx, hotelId, id, "cancelled");
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** The guest is at the desk: their details are completed and the stay starts, together. */
  async checkIn(actor: Actor, hotelId: string, id: string, input: CheckInInput) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    await this.change(actor, hotelId, "booking.checkedIn", (tx) =>
      this.writeCheckIn(tx, hotel, id, input),
    );
  }

  private async writeCheckIn(
    tx: Executor,
    hotel: { id: string; timezone: string },
    id: string,
    input: CheckInInput,
  ) {
    const stay = await this.lock(tx, hotel.id, id);
    if (!stay) return undefined;
    this.assertCanArrive(stay, todayIn(hotel.timezone));
    await tx
      .update(guests)
      .set(input)
      .where(and(eq(guests.hotelId, hotel.id), eq(guests.id, stay.guestId)));
    await this.setStatus(tx, hotel.id, id, "checked_in");
    return { id, item: await this.describe(tx, hotel.id, id) };
  }

  private assertCanArrive(
    stay: { status: string; checkIn: string; checkOut: string },
    today: string,
  ) {
    if (stay.status !== "confirmed") throw closed("Only a confirmed booking can check in");
    if (stay.checkIn > today) throw closed("Their check-in day has not come");
    if (stay.checkOut <= today) throw closed("Their stay is already over");
  }

  /**
   * A check-in asked for by talking. Says everything the desk still has to ask, never the values
   * already held; with nothing missing, it waits for a person to confirm it.
   */
  async proposeCheckIn(
    actor: Actor,
    hotelId: string,
    id: string,
    given: Partial<Record<"email" | "phone" | "country" | "document", string>>,
  ) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    const [stay] = await this.db.run({ hotelId }, (tx) =>
      tx
        .select({
          status: bookings.status,
          checkIn: bookings.checkIn,
          checkOut: bookings.checkOut,
          room: rooms.number,
          name: guests.name,
          email: guests.email,
          phone: guests.phone,
          country: guests.country,
          document: guests.document,
        })
        .from(bookings)
        .innerJoin(guests, eq(guests.id, bookings.guestId))
        .innerJoin(rooms, eq(rooms.id, bookings.roomId))
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id))),
    );
    if (!stay) throw notFound();
    this.assertCanArrive(stay, todayIn(hotel.timezone));
    const parsed = checkInSchema.safeParse({
      name: stay.name,
      email: given.email ?? stay.email ?? undefined,
      phone: given.phone ?? stay.phone ?? undefined,
      country: given.country ?? stay.country ?? undefined,
      document: given.document ?? stay.document ?? undefined,
    });
    if (!parsed.success) {
      return { missing: [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))] };
    }
    const proposal = await this.activity.propose({
      userId: actor.user.id,
      clientName: actor.clientName ?? "Application",
      kind: CHECK_IN,
      payload: {
        hotelId,
        hotel: hotel.name,
        bookingId: id,
        guest: stay.name,
        room: stay.room,
        // The guest's data: dropped once the proposal is decided.
        records: JSON.stringify(parsed.data),
      },
    });
    if (!proposal) {
      throw fail(HttpStatus.CONFLICT, "tooMany", "There are too many unconfirmed changes.");
    }
    return { proposed: "Waiting for a person to confirm it. Nothing has changed yet." };
  }

  /** Another room for the same stay, at the price already agreed. Also with the guest in house. */
  async move(actor: Actor, hotelId: string, id: string, { roomId }: MoveInput) {
    await this.change(actor, hotelId, "booking.moved", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      if (stay.status !== "confirmed" && stay.status !== "checked_in") {
        throw closed("This stay already ended or was cancelled");
      }
      await tx
        .update(bookings)
        .set({ roomId })
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** The guest never came: the room is free again and no night is owed, only what is charged. */
  async noShow(actor: Actor, hotelId: string, id: string) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    await this.change(actor, hotelId, "booking.noShow", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      if (stay.status !== "confirmed") throw closed("Only a confirmed booking can be a no-show");
      if (stay.checkIn > todayIn(hotel.timezone)) throw closed("Their check-in day has not come");
      await this.setStatus(tx, hotelId, id, "no_show");
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** More nights for a guest in the house, if the room is free for them. */
  async extend(actor: Actor, hotelId: string, id: string, { checkOut }: ExtendInput) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    await this.change(actor, hotelId, "booking.extended", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      if (stay.status !== "checked_in") throw closed("Only a guest who checked in can stay longer");
      if (checkOut <= stay.checkOut || checkOut <= todayIn(hotel.timezone)) {
        throw closed("Choose a later day than the one they leave");
      }
      if (Date.parse(checkOut) - Date.parse(stay.checkOut) > 365 * 86_400_000) {
        throw closed("A stay is extended by a year at most");
      }
      await tx
        .update(bookings)
        .set({ checkOut })
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** Takes back a step taken by mistake, one at a time. A manager's decision. */
  async undo(actor: Actor, hotelId: string, id: string) {
    await this.hotels.assertCanManage(actor, hotelId);
    await this.change(actor, hotelId, "booking.reopened", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      const before = {
        confirmed: undefined,
        checked_in: "confirmed",
        checked_out: "checked_in",
        cancelled: "confirmed",
        no_show: "confirmed",
      } as const;
      const status = before[stay.status];
      if (!status) throw closed("There is nothing to take back");
      // The room may have been given to someone else meanwhile: the database refuses that.
      await this.setStatus(tx, hotelId, id, status);
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** The guest goes before their day: the stay, and what it costs, end today. */
  async leaveToday(actor: Actor, hotelId: string, id: string) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    await this.change(actor, hotelId, "booking.shortened", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      if (stay.status !== "checked_in") throw closed("Only a guest who checked in can leave early");
      // A stay is one night at least, even when it ends the day it started.
      const firstNight = new Date(Date.parse(stay.checkIn) + 86_400_000).toISOString().slice(0, 10);
      const end = [todayIn(hotel.timezone), firstNight].sort()[1] as string;
      if (end >= stay.checkOut) throw closed("There are no nights left to give back");
      await tx
        .update(bookings)
        .set({ checkOut: end })
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** The stay ends once nothing is owed. */
  checkOut(actor: Actor, hotelId: string, id: string) {
    return this.change(actor, hotelId, "booking.checkedOut", async (tx) => {
      const stay = await this.lock(tx, hotelId, id);
      if (!stay) return undefined;
      if (stay.status !== "checked_in") throw closed("Only a guest who checked in can check out");
      const { total, paid } = await this.sums(tx, hotelId, id);
      if (stay.price === null) throw closed("Set the price per night first");
      if (total !== paid) throw closed("The account is not settled yet");
      await this.setStatus(tx, hotelId, id, "checked_out");
      return { id, item: await this.describe(tx, hotelId, id) };
    });
  }

  /** What a stay costs, what was paid and what is left. */
  async account(actor: Actor, hotelId: string, id: string) {
    const { hotel, canManage } = await this.hotels.access(actor, hotelId);
    return this.db.run({ hotelId }, async (tx) => {
      const [stay] = await tx
        .select({
          guest: guests.name,
          room: rooms.number,
          checkIn: bookings.checkIn,
          checkOut: bookings.checkOut,
          price: bookings.price,
          status: bookings.status,
        })
        .from(bookings)
        .innerJoin(guests, eq(guests.id, bookings.guestId))
        .innerJoin(rooms, eq(rooms.id, bookings.roomId))
        .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
      if (!stay) throw notFound();
      const { total, paid, extras, received, nights } = await this.sums(tx, hotelId, id);
      return {
        name: hotel.name,
        currency: hotel.currency,
        canManage,
        today: todayIn(hotel.timezone),
        ...stay,
        nights,
        charges: extras,
        payments: received,
        total,
        paid,
        balance: Math.round((total - paid) * 100) / 100,
      };
    });
  }

  addCharge(actor: Actor, hotelId: string, id: string, input: ChargeInput) {
    return this.onAccount(actor, hotelId, id, "charge.added", input.amount, async (tx) => {
      const [done] = await tx
        .insert(charges)
        .values({ ...input, hotelId, bookingId: id })
        .returning({ id: charges.id });
      return done;
    });
  }

  async addPayment(actor: Actor, hotelId: string, id: string, input: PaymentInput) {
    // Money given back is a manager's decision.
    if (input.amount < 0) await this.hotels.assertCanManage(actor, hotelId);
    const action = input.amount < 0 ? "refund.added" : "payment.added";
    return this.onAccount(actor, hotelId, id, action, Math.abs(input.amount), async (tx) => {
      const [done] = await tx
        .insert(payments)
        .values({ ...input, hotelId, bookingId: id })
        .returning({ id: payments.id });
      return done;
    });
  }

  /** A manager takes off a line typed by mistake while the stay is open. The log keeps that it happened. */
  async removeLine(
    actor: Actor,
    hotelId: string,
    id: string,
    kind: "charge" | "payment",
    line: string,
  ) {
    await this.hotels.assertCanManage(actor, hotelId);
    const table = kind === "charge" ? charges : payments;
    return this.onAccount(actor, hotelId, id, `${kind}.removed`, undefined, async (tx) => {
      const [done] = await tx
        .delete(table)
        .where(and(eq(table.hotelId, hotelId), eq(table.bookingId, id), eq(table.id, line)))
        .returning({ id: table.id, amount: table.amount });
      return done;
    });
  }

  /** The one way an account changes: never after check-out, and always logged. */
  private onAccount(
    actor: Actor,
    hotelId: string,
    bookingId: string,
    action: string,
    amount: number | undefined,
    write: (tx: Executor) => Promise<{ id: string; amount?: number } | undefined>,
  ) {
    return this.change(actor, hotelId, action, async (tx) => {
      const stay = await this.lock(tx, hotelId, bookingId);
      if (!stay) return undefined;
      // A cancelled stay stays open: a deposit may have to be given back, or a fee charged.
      if (stay.status === "checked_out") throw closed("The account closed at check-out");
      const done = await write(tx);
      if (!done) return undefined;
      const where = await this.describe(tx, hotelId, bookingId);
      return { id: done.id, item: `${(amount ?? done.amount ?? 0).toFixed(2)}, ${where}` };
    });
  }

  /** Held until the transaction ends, so a check-out and a new charge cannot cross. */
  private async lock(tx: Executor, hotelId: string, id: string) {
    const [stay] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)))
      .for("update");
    return stay;
  }

  private setStatus(
    tx: Executor,
    hotelId: string,
    id: string,
    status: (typeof BOOKING_STATUSES)[number],
  ) {
    return tx
      .update(bookings)
      .set({ status })
      .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
  }

  private async sums(tx: Executor, hotelId: string, id: string) {
    const [stay] = await tx
      .select({
        from: bookings.checkIn,
        to: bookings.checkOut,
        price: bookings.price,
        status: bookings.status,
      })
      .from(bookings)
      .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
    const extras = await tx
      .select({ id: charges.id, description: charges.description, amount: charges.amount })
      .from(charges)
      .where(and(eq(charges.hotelId, hotelId), eq(charges.bookingId, id)))
      .orderBy(asc(charges.createdAt));
    const received = await tx
      .select({
        id: payments.id,
        method: payments.method,
        amount: payments.amount,
        reference: payments.reference,
      })
      .from(payments)
      .where(and(eq(payments.hotelId, hotelId), eq(payments.bookingId, id)))
      .orderBy(asc(payments.createdAt));
    // A cancelled stay or a no-show owes no nights: only what was charged for it, such as a fee.
    const nights =
      stay && stay.status !== "cancelled" && stay.status !== "no_show"
        ? (Date.parse(stay.to) - Date.parse(stay.from)) / 86_400_000
        : 0;
    // Added up in cents: decimals do not add exactly.
    const cents = (amounts: number[]) =>
      amounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0);
    const total =
      (cents(extras.map((each) => each.amount)) + cents([stay?.price ?? 0]) * nights) / 100;
    const paid = cents(received.map((each) => each.amount)) / 100;
    return { extras, received, nights, total, paid };
  }

  async insertGuest(tx: Executor, hotelId: string, input: GuestInput) {
    const [added] = await tx
      .insert(guests)
      .values({ ...input, hotelId })
      .returning({ id: guests.id });
    return (added as { id: string }).id;
  }

  /**
   * The guest a record means: by email and name (a family or an agency shares an address), else by
   * document, else by a name with neither.
   */
  async findGuest(tx: Executor, hotelId: string, guest: GuestInput) {
    const same = guest.email
      ? and(eq(guests.email, guest.email), sql`lower(${guests.name}) = lower(${guest.name})`)
      : guest.document
        ? eq(guests.document, guest.document)
        : and(eq(guests.name, guest.name), isNull(guests.email), isNull(guests.document));
    const [found] = await tx
      .select({ id: guests.id })
      .from(guests)
      .where(and(eq(guests.hotelId, hotelId), same))
      .limit(1);
    return found?.id;
  }

  async insertBooking(tx: Executor, hotelId: string, input: BookingInput) {
    const price = input.price ?? (await this.priceOf(tx, hotelId, input.roomId));
    const [added] = await tx
      .insert(bookings)
      .values({ ...input, price, hotelId })
      .returning({ id: bookings.id });
    return (added as { id: string }).id;
  }

  /** The room's own price, or its category's. */
  private async priceOf(tx: Executor, hotelId: string, roomId: string) {
    const [room] = await tx
      .select({ own: rooms.price, usual: categories.price })
      .from(rooms)
      .innerJoin(categories, eq(categories.id, rooms.categoryId))
      .where(and(eq(rooms.hotelId, hotelId), eq(rooms.id, roomId)));
    if (!room) throw notFound();
    return room.own ?? room.usual;
  }

  /** For the log: which room and nights, without putting the guest's data there. */
  private async describe(tx: Executor, hotelId: string, id: string) {
    const [row] = await tx
      .select({ number: rooms.number, from: bookings.checkIn, to: bookings.checkOut })
      .from(bookings)
      .innerJoin(rooms, eq(rooms.id, bookings.roomId))
      .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, id)));
    return row ? `room ${row.number}, ${row.from} to ${row.to}` : "";
  }

  private async change(
    actor: Actor,
    hotelId: string,
    action: string,
    write: (tx: Executor) => Promise<{ id: string; item: string } | undefined>,
    inUse = notFound(),
  ) {
    const { hotel } = await this.hotels.access(actor, hotelId);
    try {
      return await this.db.transaction(async (tx) => {
        const done = await this.db.run({ hotelId }, write, tx);
        if (!done) throw notFound();
        await logAction(this.activity, tx, actor, action, {
          hotelId,
          hotel: hotel.name,
          item: done.item,
        });
        return { id: done.id };
      });
    } catch (error) {
      if (brokenRule(error) === OVERLAP) throw taken();
      if (brokenRule(error) === FOREIGN_KEY) throw inUse;
      throw error;
    }
  }
}
