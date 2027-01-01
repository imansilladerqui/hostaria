import {
  boolean,
  date,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const schema = pgSchema("checkin");

// No foreign keys to hotels or bookings: they belong to another module.
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const moment = () => timestamp({ withTimezone: true });

/** Whether a hotel offers online check-in, and what its guests may do there. Off until asked. */
export const settings = schema.table("settings", {
  hotelId: uuid().primaryKey(),
  enabled: boolean().notNull().default(false),
  roomChoice: boolean().notNull().default(false),
  /** One of `COLORS`. Without it, hostar.ia's own. */
  color: text(),
  /** A small PNG in base64. */
  logo: text(),
});

/** What a hotel's own server signs its calls with. Only the hash is kept. */
export const apiKeys = schema.table(
  "api_keys",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid().notNull(),
    name: text().notNull(),
    keyHash: text().notNull().unique(),
    createdAt: createdAt(),
    lastUsedAt: moment(),
  },
  (table) => [index().on(table.hotelId)],
);

/** A link to one booking. Only its hash is kept: the database cannot open anybody's check-in. */
export const links = schema.table(
  "links",
  {
    tokenHash: text().primaryKey(),
    hotelId: uuid().notNull(),
    bookingId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.bookingId)],
);

/** How far a booking's check-in got. */
export const registrations = schema.table(
  "registrations",
  {
    bookingId: uuid().primaryKey(),
    hotelId: uuid().notNull(),
    arrivalTime: text(),
    invitedAt: moment(),
    remindedAt: moment(),
    submittedAt: moment(),
  },
  (table) => [index().on(table.hotelId)],
);

export const SEXES = ["female", "male", "other"] as const;
export const DOCUMENT_TYPES = ["dni", "passport", "tie"] as const;

/** What Spain asks about each traveller (RD 933/2021, annex I). */
export const travellers = schema.table(
  "travellers",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid().notNull(),
    bookingId: uuid().notNull(),
    position: integer().notNull(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    secondLastName: text(),
    sex: text({ enum: SEXES }).notNull(),
    birthDate: date({ mode: "string" }).notNull(),
    nationality: text().notNull(),
    documentType: text({ enum: DOCUMENT_TYPES }),
    documentNumber: text(),
    documentSupport: text(),
    address: text().notNull(),
    city: text().notNull(),
    postcode: text().notNull(),
    country: text().notNull(),
    phone: text(),
    email: text(),
    /** To the first traveller. Asked only when somebody in the room is a minor. */
    kinship: text(),
  },
  (table) => [unique().on(table.bookingId, table.position), index().on(table.hotelId)],
);
