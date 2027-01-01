import { sql } from "drizzle-orm";
import {
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const schema = pgSchema("hotels");

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const hotels = schema.table("hotels", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  city: text().notNull(),
  timezone: text().notNull(),
  currency: text().notNull(),
  createdAt: createdAt(),
});

/** Who works where. A person can belong to several hotels, with one role in each. */
export const members = schema.table(
  "members",
  {
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    // No foreign key: the user belongs to another domain.
    userId: uuid().notNull(),
    role: text({ enum: ["manager", "reception"] }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.hotelId, table.userId] }), index().on(table.userId)],
);

/** A price per night, in the hotel's currency. */
const money = () => numeric({ precision: 10, scale: 2, mode: "number" });
const hotelId = () =>
  uuid()
    .notNull()
    .references(() => hotels.id, { onDelete: "cascade" });

export const categories = schema.table(
  "categories",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: hotelId(),
    name: text().notNull(),
    /** What a night costs in a room of this category, unless the room says otherwise. */
    price: money(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.hotelId, table.name), unique().on(table.hotelId, table.id)],
);

export const rooms = schema.table(
  "rooms",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: hotelId(),
    categoryId: uuid().notNull(),
    number: text().notNull(),
    /** Which floor it is on. Without one, screens read it from the number. */
    floor: integer(),
    /** Only when this room costs something other than its category. */
    price: money(),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.hotelId, table.number),
    unique().on(table.hotelId, table.id),
    index().on(table.categoryId),
    // Both columns: foreign keys ignore row level security, and a room must not point elsewhere.
    foreignKey({
      columns: [table.hotelId, table.categoryId],
      foreignColumns: [categories.hotelId, categories.id],
    }),
  ],
);

export const guests = schema.table(
  "guests",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: hotelId(),
    name: text().notNull(),
    email: text(),
    phone: text(),
    country: text(),
    /** Passport or identity card. */
    document: text(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.hotelId, table.id), index().on(table.hotelId, table.email)],
);

export const BOOKING_STATUSES = [
  "confirmed",
  "checked_in",
  "checked_out",
  "cancelled",
  "no_show",
] as const;

export const bookings = schema.table(
  "bookings",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: hotelId(),
    guestId: uuid().notNull(),
    roomId: uuid().notNull(),
    checkIn: date({ mode: "string" }).notNull(),
    checkOut: date({ mode: "string" }).notNull(),
    /** Per night, as agreed when booking: later price changes do not touch it. */
    price: money(),
    status: text({ enum: BOOKING_STATUSES }).notNull().default("confirmed"),
    /** What the guest quotes: short enough to type, and unique in its hotel. */
    code: text()
      .notNull()
      .default(sql`upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))`),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique().on(table.hotelId, table.code),
    index().on(table.hotelId, table.checkIn),
    index().on(table.guestId),
    foreignKey({
      columns: [table.hotelId, table.guestId],
      foreignColumns: [guests.hotelId, guests.id],
    }),
    foreignKey({
      columns: [table.hotelId, table.roomId],
      foreignColumns: [rooms.hotelId, rooms.id],
    }),
  ],
);

/** What a stay owes besides its nights: breakfast, parking, a minibar. */
export const charges = schema.table(
  "charges",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: hotelId(),
    bookingId: uuid().notNull(),
    description: text().notNull(),
    amount: money().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.bookingId),
    foreignKey({
      columns: [table.hotelId, table.bookingId],
      foreignColumns: [bookings.hotelId, bookings.id],
    }),
  ],
);

export const PAYMENT_METHODS = ["cash", "card", "transfer"] as const;

/** Money the hotel says it received. Nothing is charged to anyone from here. */
export const payments = schema.table(
  "payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: hotelId(),
    bookingId: uuid().notNull(),
    method: text({ enum: PAYMENT_METHODS }).notNull(),
    amount: money().notNull(),
    /** The terminal's ticket or a receipt: how the desk backs what it says it received. */
    reference: text(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.bookingId),
    foreignKey({
      columns: [table.hotelId, table.bookingId],
      foreignColumns: [bookings.hotelId, bookings.id],
    }),
  ],
);

export type Hotel = typeof hotels.$inferSelect;
export type Role = typeof members.$inferSelect.role;
