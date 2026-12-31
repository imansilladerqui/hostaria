import { z } from "zod";

/** No control or invisible characters: these are shown on screens, mail and consent prompts. */
const label = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);

const isTimezone = (value: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const currencies = new Set(Intl.supportedValuesOf("currency"));

export const hotelSchema = z.object({
  name: label,
  city: label,
  timezone: z.string().max(60).refine(isTimezone),
  currency: z
    .string()
    .toUpperCase()
    .refine((value) => currencies.has(value)),
});

export const staffSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  name: label,
  role: z.enum(["manager", "reception"]),
});

export type HotelInput = z.infer<typeof hotelSchema>;
export type StaffInput = z.infer<typeof staffSchema>;
