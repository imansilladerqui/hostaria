import { HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Executor } from "../../kernel/db/client.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { fail, HotelsService } from "./hotels.service.js";
import { type CategoryInput, type NewCategoryInput, priceSchema, type RoomInput } from "./room.js";
import { categories, hotels, rooms } from "./schema.js";
import { HotelsDb } from "./scope.js";

export const SET_PRICE = "set_category_price";

const notFound = () => fail(HttpStatus.NOT_FOUND, "notFound", "Not found");

/** Postgres says which rule was broken; the driver's error sits under Drizzle's. */
const brokenRule = (error: unknown) =>
  (error as { cause?: { code?: string } } | undefined)?.cause?.code;
const UNIQUE = "23505";
const FOREIGN_KEY = "23503";

/** The categories of a hotel, its rooms and what a night costs in each. */
@Injectable()
export class RoomsService implements OnModuleInit {
  constructor(
    private readonly db: HotelsDb,
    private readonly hotels: HotelsService,
    private readonly activity: ActivityService,
  ) {}

  onModuleInit() {
    // Asked by an AI and confirmed on screen. Permission is checked again at this moment.
    this.activity.onConfirm(SET_PRICE, async (tx, actor, payload) => {
      const hotel = await this.hotels.assertCanManage(actor, String(payload.hotelId));
      const categoryId = z.uuid().parse(payload.categoryId);
      const proposed = payload.price ? Number(payload.price) : null;
      await this.writePrice(tx, actor, hotel, categoryId, priceSchema.shape.price.parse(proposed));
      return async () => {};
    });
  }

  /** Everyone at the hotel may look; `canManage` says who may change it. */
  async inventory(actor: Actor, hotelId: string) {
    const { hotel, canManage } = await this.hotels.access(actor, hotelId);
    return this.db.run({ hotelId }, async (tx) => ({
      name: hotel.name,
      currency: hotel.currency,
      canManage,
      categories: await tx
        .select({
          id: categories.id,
          name: categories.name,
          price: categories.price,
        })
        .from(categories)
        .where(eq(categories.hotelId, hotelId))
        .orderBy(asc(categories.name)),
      rooms: await tx
        .select({
          id: rooms.id,
          number: rooms.number,
          categoryId: rooms.categoryId,
          price: rooms.price,
        })
        .from(rooms)
        .where(eq(rooms.hotelId, hotelId))
        .orderBy(asc(rooms.number)),
    }));
  }

  addCategory(actor: Actor, hotelId: string, { rooms: count, ...input }: NewCategoryInput) {
    return this.change(actor, hotelId, "category.created", input.name, async (tx) => {
      const [added] = await tx
        .insert(categories)
        .values({ ...input, hotelId })
        .returning({ id: categories.id });
      if (added && count > 0) await this.addNumbered(tx, hotelId, added.id, count);
      return added;
    });
  }

  updateCategory(actor: Actor, hotelId: string, id: string, input: CategoryInput) {
    return this.change(actor, hotelId, "category.updated", input.name, async (tx) => {
      const [done] = await tx
        .update(categories)
        .set(input)
        .where(and(eq(categories.hotelId, hotelId), eq(categories.id, id)))
        .returning({ id: categories.id });
      return done;
    });
  }

  removeCategory(actor: Actor, hotelId: string, id: string) {
    return this.change(actor, hotelId, "category.removed", undefined, async (tx) => {
      const [done] = await tx
        .delete(categories)
        .where(and(eq(categories.hotelId, hotelId), eq(categories.id, id)))
        .returning({ name: categories.name });
      return done;
    });
  }

  async setPrice(actor: Actor, hotelId: string, categoryId: string, price: number | null) {
    const hotel = await this.hotels.assertCanManage(actor, hotelId);
    await this.db.transaction((tx) => this.writePrice(tx, actor, hotel, categoryId, price));
  }

  addRoom(actor: Actor, hotelId: string, input: RoomInput) {
    return this.change(actor, hotelId, "room.created", input.number, async (tx) => {
      const [added] = await tx
        .insert(rooms)
        .values({ ...input, hotelId })
        .returning({ id: rooms.id });
      return added;
    });
  }

  updateRoom(actor: Actor, hotelId: string, id: string, input: RoomInput) {
    return this.change(actor, hotelId, "room.updated", input.number, async (tx) => {
      const [done] = await tx
        .update(rooms)
        .set(input)
        .where(and(eq(rooms.hotelId, hotelId), eq(rooms.id, id)))
        .returning({ id: rooms.id });
      return done;
    });
  }

  removeRoom(actor: Actor, hotelId: string, id: string) {
    return this.change(actor, hotelId, "room.removed", undefined, async (tx) => {
      const [done] = await tx
        .delete(rooms)
        .where(and(eq(rooms.hotelId, hotelId), eq(rooms.id, id)))
        .returning({ name: rooms.number });
      return done;
    });
  }

  /** Rooms numbered after the highest one the hotel has, starting at 101. */
  private async addNumbered(tx: Executor, hotelId: string, categoryId: string, count: number) {
    // Held until the end of the transaction, so two categories added at once do not share numbers.
    await tx.select({ id: hotels.id }).from(hotels).where(eq(hotels.id, hotelId)).for("update");
    const taken = await tx
      .select({ number: rooms.number })
      .from(rooms)
      .where(eq(rooms.hotelId, hotelId));
    // Only plain room numbers count: "A1" or "1e3" are names.
    const plain = taken.filter((room) => /^\d{1,6}$/.test(room.number));
    const last = Math.max(100, ...plain.map((room) => Number(room.number)));
    await tx.insert(rooms).values(
      Array.from({ length: count }, (_, index) => ({
        hotelId,
        categoryId,
        number: String(last + index + 1),
      })),
    );
  }

  /** The one way rooms and categories change: by a manager, inside the hotel, and logged. */
  private async change<T extends { id?: string; name?: string }>(
    actor: Actor,
    hotelId: string,
    action: string,
    item: string | undefined,
    write: (tx: Executor) => Promise<T | undefined>,
  ) {
    const hotel = await this.hotels.assertCanManage(actor, hotelId);
    try {
      return await this.db.transaction(async (tx) => {
        const done = await this.db.run({ hotelId }, write, tx);
        if (!done) throw notFound();
        await this.log(tx, actor, action, { hotel: hotel.name, item: item ?? done.name ?? "" });
        return done.id ? { id: done.id } : undefined;
      });
    } catch (error) {
      if (brokenRule(error) === UNIQUE) {
        throw fail(HttpStatus.CONFLICT, "taken", `${item} already exists in this hotel`);
      }
      if (brokenRule(error) === FOREIGN_KEY) {
        throw action === "category.removed"
          ? fail(HttpStatus.CONFLICT, "inUse", "Move or remove its rooms first")
          : notFound();
      }
      throw error;
    }
  }

  private async writePrice(
    executor: Executor,
    actor: Actor,
    hotel: { id: string; name: string; currency: string },
    categoryId: string,
    price: number | null,
  ) {
    const [done] = await this.db.run(
      { hotelId: hotel.id },
      (tx) =>
        tx
          .update(categories)
          .set({ price })
          .where(and(eq(categories.hotelId, hotel.id), eq(categories.id, categoryId)))
          .returning({ name: categories.name }),
      executor,
    );
    if (!done) throw notFound();
    await this.log(executor, actor, "price.changed", {
      hotel: hotel.name,
      item: done.name,
      price: price === null ? "none" : `${price} ${hotel.currency}`,
    });
  }

  private async log(
    executor: Executor,
    actor: Actor,
    action: string,
    detail: Record<string, string>,
  ) {
    await this.activity.record(executor, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      clientName: actor.clientName,
      action,
      detail,
    });
  }
}
