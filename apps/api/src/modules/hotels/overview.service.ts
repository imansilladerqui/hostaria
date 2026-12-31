import { HttpStatus, Injectable } from "@nestjs/common";
import { and, asc, count, gt, gte, inArray, lte } from "drizzle-orm";
import type { Actor } from "../../kernel/http/actor.js";
import { PeopleService } from "../platform/index.js";
import { fail } from "./hotels.service.js";
import { bookings, guests, hotels, members, payments, rooms } from "./schema.js";
import { HotelsDb } from "./scope.js";

const DAYS = 14;
const DAY_MS = 86_400_000;

/** A moment as the date it was at a hotel. */
const dateIn = (timeZone: string) => {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone });
  return (at: Date) => format.format(at);
};

/**
 * How the platform is doing, for who runs it: money taken and growth, day by day. Counts and sums
 * only: no guest leaves their hotel. Each hotel's days are its own.
 */
@Injectable()
export class OverviewService {
  constructor(
    private readonly db: HotelsDb,
    private readonly people: PeopleService,
  ) {}

  async show(actor: Actor) {
    if (!(await this.people.isAdmin(actor.user.id))) {
      throw fail(HttpStatus.FORBIDDEN, "adminsOnly", "Only an administrator can do that");
    }
    // A day more than shown: hotels east and west of the server are on other dates.
    const since = new Date(Date.now() - (DAYS + 1) * DAY_MS);
    const around = (days: number) =>
      new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

    return this.db.run({ all: true }, async (tx) => {
      const all = await tx.select().from(hotels).orderBy(asc(hotels.name));
      const perHotel = {
        rooms: await tx
          .select({ hotelId: rooms.hotelId, total: count() })
          .from(rooms)
          .groupBy(rooms.hotelId),
        team: await tx
          .select({ hotelId: members.hotelId, total: count() })
          .from(members)
          .groupBy(members.hotelId),
        guests: await tx
          .select({ hotelId: guests.hotelId, total: count() })
          .from(guests)
          .groupBy(guests.hotelId),
        bookings: await tx
          .select({ hotelId: bookings.hotelId, total: count() })
          .from(bookings)
          .groupBy(bookings.hotelId),
      };
      const newGuests = await tx
        .select({ hotelId: guests.hotelId, at: guests.createdAt })
        .from(guests)
        .where(gte(guests.createdAt, since));
      const newBookings = await tx
        .select({ hotelId: bookings.hotelId, at: bookings.createdAt })
        .from(bookings)
        .where(gte(bookings.createdAt, since));
      const taken = await tx
        .select({ hotelId: payments.hotelId, at: payments.createdAt, amount: payments.amount })
        .from(payments)
        .where(gte(payments.createdAt, since));
      // Who sleeps tonight, give or take the time zone, which is settled per hotel below.
      const staying = await tx
        .select({
          hotelId: bookings.hotelId,
          roomId: bookings.roomId,
          checkIn: bookings.checkIn,
          checkOut: bookings.checkOut,
        })
        .from(bookings)
        .where(
          and(
            inArray(bookings.status, ["confirmed", "checked_in"]),
            lte(bookings.checkIn, around(1)),
            gt(bookings.checkOut, around(-1)),
          ),
        );

      // Oldest first; the last one is today.
      const days = Array.from({ length: DAYS }, () => ({
        guests: 0,
        bookings: 0,
        collected: {} as Record<string, number>,
      }));
      const list = all.map((hotel) => {
        const dateOf = dateIn(hotel.timezone);
        const today = dateOf(new Date());
        /** Where a moment falls in the series; nothing if it is older. */
        const dayOf = (at: Date) =>
          days[DAYS - 1 - (Date.parse(today) - Date.parse(dateOf(at))) / DAY_MS];
        const own = <T extends { hotelId: string }>(rows: T[]) =>
          rows.filter((row) => row.hotelId === hotel.id);
        const total = (kind: keyof typeof perHotel) => own(perHotel[kind])[0]?.total ?? 0;

        for (const { at } of own(newGuests)) {
          const day = dayOf(at);
          if (day) day.guests += 1;
        }
        for (const { at } of own(newBookings)) {
          const day = dayOf(at);
          if (day) day.bookings += 1;
        }
        let collectedToday = 0;
        for (const { at, amount } of own(taken)) {
          const day = dayOf(at);
          if (!day) continue;
          // Added up in cents: decimals do not add exactly.
          const sum = (day.collected[hotel.currency] ?? 0) * 100 + Math.round(amount * 100);
          day.collected[hotel.currency] = Math.round(sum) / 100;
          if (dateOf(at) === today) collectedToday += Math.round(amount * 100);
        }
        const tonight = own(staying).filter(
          (stay) => stay.checkIn <= today && stay.checkOut > today,
        );
        return {
          id: hotel.id,
          name: hotel.name,
          city: hotel.city,
          currency: hotel.currency,
          rooms: total("rooms"),
          team: total("team"),
          guests: total("guests"),
          bookings: total("bookings"),
          taken: new Set(tonight.map((stay) => stay.roomId)).size,
          newGuests: own(newGuests).filter((row) => dateOf(row.at) === today).length,
          collected: collectedToday / 100,
        };
      });
      const newHotels = all.filter(
        (hotel) => hotel.createdAt.getTime() > Date.now() - 30 * DAY_MS,
      ).length;
      return { hotels: list, days, newHotels };
    });
  }
}
