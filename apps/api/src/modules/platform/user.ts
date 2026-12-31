import { z } from "zod";

export const emailSchema = z.email().transform((value) => value.toLowerCase());

/** No control or invisible characters: names are shown on screens and consent prompts. */
export const nameSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);

/** A longer password would only make the hash work harder. */
export const PASSWORD_MAX_LENGTH = 200;
