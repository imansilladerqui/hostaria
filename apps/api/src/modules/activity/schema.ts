import { index, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const activity = pgSchema("activity");

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** Changes requested by an AI, waiting for a person to confirm them on screen. */
export const proposals = activity.table(
  "proposals",
  {
    id: uuid().primaryKey().defaultRandom(),
    // No foreign key: the user belongs to another domain.
    userId: uuid().notNull(),
    clientName: text().notNull(),
    kind: text().notNull(),
    payload: jsonb().$type<Record<string, string>>().notNull(),
    status: text({ enum: ["pending", "confirmed", "rejected"] })
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index().on(table.userId, table.status)],
);

/** Who did what, from where and when. Append only. */
export const entries = activity.table(
  "entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().notNull(),
    actorName: text().notNull(),
    channel: text({ enum: ["ui", "ai", "cli"] }).notNull(),
    clientName: text(),
    action: text().notNull(),
    detail: jsonb().$type<Record<string, string>>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId, table.createdAt)],
);
