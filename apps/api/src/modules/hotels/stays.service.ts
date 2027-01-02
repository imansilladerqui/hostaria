import { HttpStatus, Injectable } from "@nestjs/common";
import { and, asc, eq, gte, inArray, lt, lte, ne, sql } from "drizzle-orm";
import type { Executor } from "../../kernel/db/client.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { fail, HotelsService } from "./hotels.service.js";
import { bookings, categories, guests, hotels, rooms } from "./schema.js";
import { HotelsDb } from "./scope.js";
import { brokenRule, notFound, OVERLAP } from "./shared.js";

/** Somebody with a booking, not an account: the log names them as the guest. */
const GUEST_ID = "00000000-0000-0000-0000-000000000000";

const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
const daysAfter = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

const price = sql<number | null>`coalesce(${rooms.price}, ${categories.price})`.mapWith(Number);

const columns = {
  bookingId: bookings.id,
  code: bookings.code,
  checkIn: bookings.checkIn,
  checkOut: bookings.checkOut,
  status: bookings.status,
  guest: { name: guests.name, email: guests.email, country: guests.country },
  room: { id: rooms.id, number: rooms.number, floor: rooms.floor, category: categories.name },
};

export type Stay = {
  bookingId: string;
  code: string;
  checkIn: string;
  checkOut: string;
  status: (typeof bookings.$inferSelect)["status"];
  guest: { name: string; email: string | null; country: string | null };
  room: { id: string; number: string; floor: number | null; category: string };
};

type Confirmation = (
  hotelId: string,
  bookingId: string,
) => Promise<{ link: string; button: string } | undefined>;

/**
 * What other modules may know and do about stays. Whoever calls it for a guest must have checked
 * that the guest owns that booking: nothing here asks who is at the other end.
 */
@Injectable()
export class StaysService {
  private confirmation: Confirmation = async () => undefined;

  constructor(
    private readonly db: HotelsDb,
    private readonly hotels: HotelsService,
    private readonly activity: ActivityService,
  ) {}

  /** For the people of the hotel: a hotel that is not theirs answers as one that does not exist. */
  access(actor: Actor, hotelId: string) {
    return this.hotels.access(actor, hotelId);
  }

  assertCanManage(actor: Actor, hotelId: string) {
    return this.hotels.assertCanManage(actor, hotelId);
  }

  /** Registers what a booking confirmation may offer the guest to do. */
  onConfirmation(confirmation: Confirmation) {
    this.confirmation = confirmation;
  }

  confirmationAction(hotelId: string, bookingId: string) {
    return this.confirmation(hotelId, bookingId);
  }

  /** For hiding them from an AI model, wherever they are written. */
  async guestNames(hotelId: string) {
    const rows = await this.db.run({ hotelId }, (tx) =>
      tx.select({ name: guests.name }).from(guests).where(eq(guests.hotelId, hotelId)),
    );
    return rows.map((row) => row.name);
  }

  async hotel(hotelId: string) {
    const [hotel] = await this.db.run({ hotelId }, (tx) =>
      tx.select().from(hotels).where(eq(hotels.id, hotelId)),
    );
    if (!hotel) throw notFound();
    const { name, city, currency, timezone } = hotel;
    return { name, city, currency, timezone, today: todayIn(timezone) };
  }

  async find(hotelId: string, bookingId: string): Promise<Stay | undefined> {
    const [stay] = await this.db.run({ hotelId }, (tx) =>
      this.select(tx).where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, bookingId))),
    );
    return stay;
  }

  /** The booking a guest means, only when both the code and their email are right. */
  async byCode(hotelId: string, code: string, email: string) {
    const [stay] = await this.db.run({ hotelId }, (tx) =>
      this.select(tx).where(
        and(
          eq(bookings.hotelId, hotelId),
          eq(bookings.code, code.toUpperCase()),
          sql`lower(${guests.email}) = lower(${email})`,
        ),
      ),
    );
    return stay;
  }

  /** Stays still to come or under way, the soonest first. */
  async current(hotelId: string) {
    const { today } = await this.hotel(hotelId);
    return this.db.run({ hotelId }, (tx) =>
      this.select(tx)
        .where(
          and(
            eq(bookings.hotelId, hotelId),
            inArray(bookings.status, ["confirmed", "checked_in"]),
            gte(bookings.checkOut, today),
          ),
        )
        .orderBy(asc(bookings.checkIn), asc(rooms.number)),
    );
  }

  /** Who is still to arrive within the next days, today included. */
  async arriving(hotelId: string, days: number) {
    const { today } = await this.hotel(hotelId);
    return this.db.run({ hotelId }, (tx) =>
      this.select(tx).where(
        and(
          eq(bookings.hotelId, hotelId),
          eq(bookings.status, "confirmed"),
          gte(bookings.checkIn, today),
          lte(bookings.checkIn, daysAfter(today, days)),
        ),
      ),
    );
  }

  /** Of these bookings, the ones whose stay ended before that day. */
  async endedBefore(hotelId: string, bookingIds: string[], day: string) {
    if (bookingIds.length === 0) return [];
    const rows = await this.db.run({ hotelId }, (tx) =>
      tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.hotelId, hotelId),
            inArray(bookings.id, bookingIds),
            lt(bookings.checkOut, day),
          ),
        ),
    );
    return rows.map((row) => row.id);
  }

  /**
   * The rooms a guest may move their own booking to: the one they have, and those of its category
   * and price that are free on all their nights. Nothing about who is in the others.
   */
  async roomChoices(hotelId: string, bookingId: string) {
    return this.db.run({ hotelId }, (tx) => this.choices(tx, hotelId, bookingId));
  }

  async chooseRoom(hotelId: string, bookingId: string, roomId: string) {
    const { name } = await this.hotel(hotelId);
    try {
      await this.db.transaction(async (tx) => {
        const item = await this.db.run(
          { hotelId },
          async (scoped) => {
            const [stay] = await scoped
              .select({ status: bookings.status, from: bookings.checkIn, to: bookings.checkOut })
              .from(bookings)
              .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, bookingId)))
              .for("update");
            if (stay?.status !== "confirmed") throw notFound();
            const choices = await this.choices(scoped, hotelId, bookingId);
            const room = choices.find((choice) => choice.id === roomId);
            if (!room) throw this.gone();
            await scoped
              .update(bookings)
              .set({ roomId })
              .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, bookingId)));
            return `room ${room.number}, ${stay.from} to ${stay.to}`;
          },
          tx,
        );
        await this.activity.record(tx, {
          userId: GUEST_ID,
          actorName: "Guest",
          channel: "ui",
          action: "booking.moved",
          detail: { hotelId, hotel: name, item },
        });
      });
    } catch (error) {
      // Two guests at once: the database lets only one keep the room.
      if (brokenRule(error) === OVERLAP) throw this.gone();
      throw error;
    }
  }

  /** What the guest gave while checking in, so the desk finds it filled. Still to be verified. */
  async fillGuest(
    hotelId: string,
    bookingId: string,
    details: { phone: string | null; country: string; document: string | null },
  ) {
    await this.db.run({ hotelId }, (tx) =>
      tx
        .update(guests)
        .set(details)
        .where(
          and(
            eq(guests.hotelId, hotelId),
            sql`${guests.id} = (select ${bookings.guestId} from ${bookings}
              where ${bookings.id} = ${bookingId} and ${bookings.hotelId} = ${hotelId})`,
          ),
        ),
    );
  }

  private gone() {
    return fail(HttpStatus.CONFLICT, "roomTaken", "That room is no longer free. Choose another.");
  }

  private select(tx: Executor) {
    return tx
      .select(columns)
      .from(bookings)
      .innerJoin(guests, eq(guests.id, bookings.guestId))
      .innerJoin(rooms, eq(rooms.id, bookings.roomId))
      .innerJoin(categories, eq(categories.id, rooms.categoryId));
  }

  private async choices(tx: Executor, hotelId: string, bookingId: string) {
    const [mine] = await tx
      .select({
        roomId: rooms.id,
        categoryId: rooms.categoryId,
        price,
        from: bookings.checkIn,
        to: bookings.checkOut,
      })
      .from(bookings)
      .innerJoin(rooms, eq(rooms.id, bookings.roomId))
      .innerJoin(categories, eq(categories.id, rooms.categoryId))
      .where(and(eq(bookings.hotelId, hotelId), eq(bookings.id, bookingId)));
    if (!mine) throw notFound();
    const busy = tx
      .select({ roomId: bookings.roomId })
      .from(bookings)
      .where(
        and(
          eq(bookings.hotelId, hotelId),
          ne(bookings.id, bookingId),
          ne(bookings.status, "cancelled"),
          lt(bookings.checkIn, mine.to),
          sql`${bookings.checkOut} > ${mine.from}`,
        ),
      );
    return tx
      .select({ id: rooms.id, number: rooms.number, floor: rooms.floor })
      .from(rooms)
      .innerJoin(categories, eq(categories.id, rooms.categoryId))
      .where(
        and(
          eq(rooms.hotelId, hotelId),
          eq(rooms.categoryId, mine.categoryId),
          sql`coalesce(${rooms.price}, ${categories.price}) is not distinct from ${mine.price}`,
          sql`${rooms.id} not in ${busy}`,
        ),
      )
      .orderBy(asc(rooms.number));
  }
}
