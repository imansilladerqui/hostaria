import { z } from "zod";

/** No control or invisible characters: these are shown on screens and consent prompts. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u);

/** Null clears it. */
export const price = z.number().positive().max(1_000_000).multipleOf(0.01).nullable();

export const categorySchema = z.object({
  name: text(60),
  capacity: z.number().int().min(1).max(20),
});
export const priceSchema = z.object({ price });
export const roomSchema = z.object({ number: text(10), categoryId: z.uuid(), price });

export type CategoryInput = z.infer<typeof categorySchema>;
export type PriceInput = z.infer<typeof priceSchema>;
export type RoomInput = z.infer<typeof roomSchema>;
