import { z } from "zod";

/** No control or invisible characters: these are shown on screens and consent prompts. */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u);

/** Null clears it. */
export const price = z.number().positive().max(1_000_000).multipleOf(0.01).nullable();

export const categorySchema = z.object({ name: text(60) });
/** A new category may come with its rooms, numbered for it. */
export const newCategorySchema = categorySchema.extend({
  rooms: z.number().int().min(0).max(100).default(0),
});
export const priceSchema = z.object({ price });
export const floor = z.number().int().min(-5).max(200).nullable().default(null);
export const roomSchema = z.object({ number: text(10), categoryId: z.uuid(), price, floor });

export type CategoryInput = z.infer<typeof categorySchema>;
export type NewCategoryInput = z.infer<typeof newCategorySchema>;
export type PriceInput = z.infer<typeof priceSchema>;
export type RoomInput = z.infer<typeof roomSchema>;
