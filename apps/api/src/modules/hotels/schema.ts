import { index, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

export type Hotel = typeof hotels.$inferSelect;
export type Role = typeof members.$inferSelect.role;
