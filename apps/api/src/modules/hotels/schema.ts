import {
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
    capacity: integer().notNull(),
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
    /** Only when this room costs something other than its category. */
    price: money(),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.hotelId, table.number),
    index().on(table.categoryId),
    // Both columns: foreign keys ignore row level security, and a room must not point elsewhere.
    foreignKey({
      columns: [table.hotelId, table.categoryId],
      foreignColumns: [categories.hotelId, categories.id],
    }),
  ],
);

export type Hotel = typeof hotels.$inferSelect;
export type Role = typeof members.$inferSelect.role;
