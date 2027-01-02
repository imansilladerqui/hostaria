import { HttpException, HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { Executor } from "../../kernel/db/client.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { type RecordsInput, recordsSchema } from "./booking.js";
import { BookingsService } from "./bookings.service.js";
import { fail, HotelsService } from "./hotels.service.js";
import { bookings, categories, charges, payments, rooms } from "./schema.js";
import { HotelsDb } from "./scope.js";
import { brokenRule, logAction, OVERLAP, UNIQUE } from "./shared.js";

export const ADD_RECORDS = "add_records";

/** Undoes a rehearsal: everything it wrote is thrown away with the transaction. */
class Rehearsal extends Error {
  constructor(readonly added: Added) {
    super("rehearsal");
  }
}

export type Added = Record<"categories" | "rooms" | "guests" | "bookings", string[]>;

export const summary = (added: Added) =>
  Object.entries(added)
    .filter(([, names]) => names.length > 0)
    .map(([kind, names]) => {
      const more = names.length > 5 ? ", …" : "";
      return `${names.length} ${kind} (${names.slice(0, 5).join(", ")}${more})`;
    })
    .join("; ") || "nothing new";

/**
 * Adds categories, rooms, guests and bookings together, all or none. What is already there is left
 * as it is, so sending the same records twice does not repeat them.
 */
@Injectable()
export class RecordsService implements OnModuleInit {
  constructor(
    private readonly db: HotelsDb,
    private readonly hotels: HotelsService,
    private readonly desk: BookingsService,
    private readonly activity: ActivityService,
  ) {}

  onModuleInit() {
    // Asked by an AI and confirmed on screen. Permission is checked again at this moment.
    this.activity.onConfirm(ADD_RECORDS, async (tx, actor, payload) => {
      const input = recordsSchema.parse(JSON.parse(payload.records ?? "{}"));
      const hotel = await this.allowed(actor, String(payload.hotelId), input);
      await this.addIn(tx, actor, hotel, input);
      return async () => {};
    });
  }

  /** `keep` writes in the same transaction: both happen or neither does. */
  async add(
    actor: Actor,
    hotelId: string,
    input: RecordsInput,
    keep?: (tx: Executor, added: Added) => Promise<unknown>,
  ) {
    const hotel = await this.allowed(actor, hotelId, input);
    try {
      return await this.db.transaction(async (tx) => {
        const added = await this.addIn(tx, actor, hotel, input);
        await keep?.(tx, added);
        return added;
      });
    } catch (error) {
      // Someone else added one of them in the meantime.
      if (brokenRule(error) !== UNIQUE) throw error;
      throw fail(HttpStatus.CONFLICT, "taken", "The hotel changed while adding: send it again");
    }
  }

  /** What `add` would do, without doing it: says what is wrong before anyone is asked to confirm. */
  async rehearse(actor: Actor, hotelId: string, input: RecordsInput) {
    const hotel = await this.allowed(actor, hotelId, input);
    try {
      await this.db.transaction(async (tx) => {
        throw new Rehearsal(await this.addIn(tx, actor, hotel, input));
      });
    } catch (error) {
      if (error instanceof Rehearsal) return { hotel, added: error.added };
      throw error;
    }
    throw new Error("A rehearsal always ends by undoing itself");
  }

  /** Categories, rooms and refunds are a manager's; guests and bookings, anyone's at the hotel. */
  private async allowed(actor: Actor, hotelId: string, input: RecordsInput) {
    const refunds = input.bookings.some((each) => each.payments.some((paid) => paid.amount < 0));
    if (refunds || input.categories.length + input.rooms.length > 0) {
      return this.hotels.assertCanManage(actor, hotelId);
    }
    return (await this.hotels.access(actor, hotelId)).hotel;
  }

  private async addIn(
    executor: Executor,
    actor: Actor,
    hotel: { id: string; name: string },
    input: RecordsInput,
  ) {
    const added = await this.db.run(
      { hotelId: hotel.id },
      (tx) => this.write(tx, hotel.id, input),
      executor,
    );
    await logAction(this.activity, executor, actor, "records.added", {
      hotelId: hotel.id,
      hotel: hotel.name,
      item: Object.entries(added)
        .map(([kind, names]) => `${names.length} ${kind}`)
        .join(", "),
    });
    return added;
  }

  private async write(tx: Executor, hotelId: string, input: RecordsInput) {
    const added: Added = { categories: [], rooms: [], guests: [], bookings: [] };
    const known = await tx.select().from(categories).where(eq(categories.hotelId, hotelId));
    const categoryIds = new Map(known.map((row) => [row.name.toLowerCase(), row.id]));
    for (const { name, price } of input.categories) {
      if (categoryIds.has(name.toLowerCase())) continue;
      const [row] = await tx
        .insert(categories)
        .values({ hotelId, name, price })
        .returning({ id: categories.id });
      categoryIds.set(name.toLowerCase(), (row as { id: string }).id);
      added.categories.push(name);
    }

    const existing = await tx.select().from(rooms).where(eq(rooms.hotelId, hotelId));
    const roomIds = new Map(existing.map((row) => [row.number, row.id]));
    for (const { number, category, price, floor } of input.rooms) {
      if (roomIds.has(number)) continue;
      const categoryId = categoryIds.get(category.toLowerCase());
      if (!categoryId) throw unknown(`Room ${number}: there is no category "${category}"`);
      const [row] = await tx
        .insert(rooms)
        .values({ hotelId, number, categoryId, price, floor })
        .returning({ id: rooms.id });
      roomIds.set(number, (row as { id: string }).id);
      added.rooms.push(number);
    }

    const guestId = async (guest: RecordsInput["guests"][number]) => {
      const found = await this.desk.findGuest(tx, hotelId, guest);
      if (found) return found;
      added.guests.push(guest.name);
      return this.desk.insertGuest(tx, hotelId, guest);
    };
    for (const guest of input.guests) await guestId(guest);

    for (const booked of input.bookings) {
      const { guest, room, charges: extras, payments: paid, ...stay } = booked;
      const roomId = roomIds.get(room);
      if (!roomId) throw unknown(`Booking of ${guest.name}: there is no room ${room}`);
      const booking = { ...stay, roomId, guestId: await guestId(guest) };
      const [same] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.roomId, roomId),
            eq(bookings.guestId, booking.guestId),
            // Not the check-out: a guest who left early is the same booking.
            eq(bookings.checkIn, stay.checkIn),
          ),
        );
      if (same) continue;
      const label = `room ${room} from ${stay.checkIn}`;
      try {
        const bookingId = await this.desk.insertBooking(tx, hotelId, booking);
        const of = { hotelId, bookingId };
        if (extras.length)
          await tx.insert(charges).values(extras.map((each) => ({ ...each, ...of })));
        if (paid.length) await tx.insert(payments).values(paid.map((each) => ({ ...each, ...of })));
      } catch (error) {
        if (brokenRule(error) !== OVERLAP) throw error;
        throw fail(HttpStatus.CONFLICT, "roomTaken", `Already booked: ${label}`);
      }
      added.bookings.push(label);
    }
    return added;
  }
}

const unknown = (message: string): HttpException =>
  fail(HttpStatus.UNPROCESSABLE_ENTITY, "unknownReference", message);
