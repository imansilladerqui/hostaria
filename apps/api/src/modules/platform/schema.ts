import {
  bigint,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

/** This domain's tables. No other domain queries or references them. */
export const platform = pgSchema("platform");

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const users = platform.table("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  /** How they like the screens. Empty until they choose: then the browser decides. */
  language: text({ enum: ["en", "es"] }),
  theme: text({ enum: ["light", "dark"] }),
  createdAt: createdAt(),
});

/** A 128 px square JPEG, resized by the browser before it is sent. */
export const avatars = platform.table("avatars", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  image: text().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull(),
});

export const platformAdmins = platform.table("platform_admins", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

/** Browser sessions. Only the token hash is stored, never the token. */
export const sessions = platform.table(
  "sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tokenHash: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userAgent: text().notNull().default(""),
    createdAt: createdAt(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index().on(table.userId)],
);

/** What the OAuth server stores: apps, grants, codes and tokens. */
export const oauthRecords = platform.table(
  "oauth_records",
  {
    model: text().notNull(),
    id: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    grantId: text(),
    uid: text(),
    userCode: text(),
    expiresAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.model, table.id] }),
    index().on(table.grantId),
    index().on(table.model, table.uid),
  ],
);

/** Second factors a person has chosen. Any one of them completes a sign-in. */
export const factors = platform.table(
  "factors",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text({ enum: ["passkey"] }).notNull(),
    label: text().notNull(),
    /** The passkey's credential id. */
    externalId: text().notNull(),
    publicKey: text(),
    counter: bigint({ mode: "number" }).notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.userId, table.kind, table.externalId), index().on(table.userId)],
);

/**
 * A second-factor step in progress. A sign-in that has only passed the password lives here, not in
 * `sessions`, so it cannot be used for anything else.
 */
export const challenges = platform.table("challenges", {
  id: uuid().primaryKey().defaultRandom(),
  tokenHash: text().notNull().unique(),
  /** Empty while a passkey sign-in has not said who is asking. */
  userId: uuid().references(() => users.id, { onDelete: "cascade" }),
  purpose: text({
    enum: ["signIn", "enrol", "invite", "passwordless", "confirm", "reset"],
  }).notNull(),
  /** Enrolment only: it dies with the session that asked for it. */
  sessionId: uuid().references(() => sessions.id, { onDelete: "cascade" }),
  data: jsonb().$type<ChallengeData>().notNull().default({}),
  attempts: integer().notNull().default(0),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

export type FactorKind = typeof factors.$inferSelect.kind;
export type ChallengeData = { webauthn?: string };

/** Keys generated on first boot (token and cookie signing). */
export const serverKeys = platform.table("server_keys", {
  name: text().primaryKey(),
  value: jsonb().$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});
