import { z } from "zod";
import { DOCUMENT_TYPES, SEXES } from "./schema.js";

/** No control or invisible characters: these are shown on screens and printed. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const optional = (max: number) => text(max).nullable().default(null);

const traveller = z.object({
  /** Of someone saved before: their document is kept when none is sent again. */
  id: z.uuid().optional(),
  firstName: text(80),
  lastName: text(80),
  secondLastName: optional(80),
  sex: z.enum(SEXES),
  birthDate: z.iso.date(),
  nationality: text(60),
  documentType: z.enum(DOCUMENT_TYPES).nullable().default(null),
  documentNumber: optional(20),
  documentSupport: optional(20),
  address: text(160),
  city: text(80),
  postcode: text(12),
  country: text(60),
  phone: optional(40),
  email: z.email().max(254).nullable().default(null),
  kinship: optional(40),
});

/** As many as share a room. */
export const MAX_TRAVELLERS = 8;

export const checkinSchema = z.object({
  travellers: z.array(traveller).min(1).max(MAX_TRAVELLERS),
  arrivalTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .default(null),
});
/** What the guest's chat sends: it is kept by the guest's page, not by us. */
export const chatSchema = z.object({
  messages: z
    .array(
      z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(2000) }),
    )
    .min(1)
    .max(40)
    .refine((said) => said[0]?.role === "user" && said.at(-1)?.role === "user"),
});
export const roomChoiceSchema = z.object({ roomId: z.uuid() });
/** Each dark enough for white text on it. */
export const COLORS = [
  "#3b4cca",
  "#0f766e",
  "#166534",
  "#9a3412",
  "#9f1239",
  "#6b21a8",
  "#1f2937",
] as const;
export const settingsSchema = z.object({
  enabled: z.boolean(),
  roomChoice: z.boolean(),
  color: z.enum(COLORS).nullable().default(null),
});
export const logoSchema = z.object({ image: z.base64().max(90_000) });
export const keySchema = z.object({ name: text(60) });
const booking = { code: z.string().trim().min(4).max(20), email: z.email().max(254) };
export const requestSchema = z.object({ hotelId: z.uuid(), ...booking });
export const sessionSchema = z.object(booking);
export const linkSchema = z.object({ send: z.boolean() });

export type ChatInput = z.infer<typeof chatSchema>;
export type TravellerInput = z.infer<typeof traveller>;
export type CheckinInput = z.infer<typeof checkinSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;

export const ageOn = (birthDate: string, day: string) => {
  const years = Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return day.slice(5) < birthDate.slice(5) ? years - 1 : years;
};

/** From this age a document is asked, and the parte de entrada signed. */
export const DOCUMENT_AGE = 14;

/**
 * What is missing for the law, said so the guest can fix it. The first traveller is who booked:
 * an adult who can be reached.
 */
export const missing = (people: TravellerInput[], arrival: string, today: string) => {
  const minors = people.some((person) => ageOn(person.birthDate, arrival) < 18);
  for (const [index, person] of people.entries()) {
    const who = `Traveller ${index + 1}`;
    const age = ageOn(person.birthDate, arrival);
    if (person.birthDate > today || age > 120) return `${who}: check the date of birth`;
    if (index === 0 && age < 18) return `${who}: must be an adult`;
    if (index === 0 && !(person.phone && person.email)) return `${who}: add a phone and an email`;
    if (age >= DOCUMENT_AGE) {
      if (!(person.documentType && person.documentNumber)) return `${who}: add their document`;
      if (person.documentType !== "passport" && !person.documentSupport) {
        return `${who}: add the support number of the document`;
      }
    }
    if (index > 0 && minors && !person.kinship) {
      return `${who}: say how they are related to the first traveller`;
    }
  }
  return undefined;
};
