import { type SQL, sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Step } from "../../kernel/ai/trace.js";

export const assistant = pgSchema("assistant");
const moment = () => timestamp({ withTimezone: true });
const createdAt = () => moment().notNull().defaultNow();

/** One person's conversation about one hotel. */
export const conversations = assistant.table(
  "conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().notNull(),
    hotelId: uuid().notNull(),
    title: text().notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (table) => [index().on(table.userId, table.hotelId, table.updatedAt)],
);

export const messages = assistant.table(
  "messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid().notNull(),
    position: integer().notNull(),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    content: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.conversationId, table.position)],
);

/** What each call to the model cost, in tokens. It outlives its conversation. */
export const usage = assistant.table(
  "usage",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().notNull(),
    hotelId: uuid().notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    cacheReadTokens: integer().notNull(),
    cacheWriteTokens: integer().notNull(),
    toolCalls: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.hotelId, table.createdAt)],
);

/** How one answer was produced, for the platform to find what is slow, costly or failing. */
export const traces = assistant.table(
  "traces",
  {
    id: uuid().primaryKey().defaultRandom(),
    source: text({ enum: ["staff", "guest"] }).notNull(),
    hotelId: uuid().notNull(),
    userId: uuid(),
    model: text(),
    outcome: text({ enum: ["answered", "refused", "tooManySteps", "failed"] }).notNull(),
    ms: integer().notNull(),
    steps: jsonb().$type<Step[]>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.createdAt)],
);

/** What a hotel writes down for the AI to answer from: its rules, its services. */
export const documents = assistant.table(
  "documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid().notNull(),
    title: text().notNull(),
    content: text().notNull(),
    /** Off until a manager says so: documents may hold what only the staff should read. */
    forGuests: boolean().notNull().default(false),
    updatedAt: createdAt(),
  },
  (table) => [index().on(table.hotelId)],
);

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/** The pieces of a document: what is searched and what reaches the model. */
export const chunks = assistant.table(
  "chunks",
  {
    id: uuid().primaryKey().defaultRandom(),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    hotelId: uuid().notNull(),
    position: integer().notNull(),
    title: text().notNull(),
    content: text().notNull(),
    /** Words reduced to their root, in Spanish and in English, without accents. */
    search: tsvector().generatedAlwaysAs(
      (): SQL =>
        sql`to_tsvector('spanish', translate(lower(title || ' ' || content), 'áéíóúü', 'aeiouu')) || to_tsvector('english', title || ' ' || content)`,
    ),
  },
  (table) => [index().on(table.documentId), index().using("gin", table.search)],
);

/** What a person asked to be remembered about how to help them, in one hotel. Only theirs. */
export const memories = assistant.table(
  "memories",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().notNull(),
    hotelId: uuid().notNull(),
    note: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId, table.hotelId)],
);

/** The AI of a hotel, where it is not as it comes: off, or with its own monthly limit. */
export const budgets = assistant.table("budgets", {
  hotelId: uuid().primaryKey(),
  enabled: boolean().notNull().default(true),
  /** Empty: the default limit, whatever it is then. */
  monthlyUsd: numeric({ precision: 8, scale: 2, mode: "number" }),
});
