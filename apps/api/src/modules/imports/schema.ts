import { index, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const imports = pgSchema("imports");

export const KINDS = ["rooms", "guests", "bookings"] as const;

/** Everything each import brought in, kept as the hotel's record of it. */
export const records = imports.table(
  "records",
  {
    id: uuid().primaryKey().defaultRandom(),
    // No foreign keys: hotels and people belong to other modules.
    hotelId: uuid().notNull(),
    userId: uuid().notNull(),
    actorName: text().notNull(),
    fileName: text().notNull(),
    kind: text({ enum: KINDS }).notNull(),
    /** Which column of the file filled each field. */
    mapping: jsonb().$type<Record<string, string>>().notNull(),
    /** Names of what was new. What was already there is only in the rows. */
    added: jsonb().$type<Record<string, string[]>>().notNull(),
    /** The file as it was sent. Null once the guests in it must be forgotten. */
    content: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.hotelId, table.createdAt)],
);
