import { HttpException, HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { PeopleService } from "../platform/index.js";
import type { HotelInput } from "./hotel.js";
import { hotels, members, type Role } from "./schema.js";
import { HotelsDb } from "./scope.js";

export const fail = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);

/**
 * Hotels, and who may do what in each. Every read and change of a hotel's data goes through
 * `access`: that is the wall between hotels.
 */
@Injectable()
export class HotelsService implements OnModuleInit {
  constructor(
    private readonly db: HotelsDb,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
  ) {}

  onModuleInit() {
    // A manager's log shows what was done in their hotels, not only by them.
    this.activity.onManagedHotels(async (userId) => {
      const managed = await this.db.run({ userId }, (tx) =>
        tx
          .select({ hotelId: members.hotelId })
          .from(members)
          .where(and(eq(members.userId, userId), eq(members.role, "manager"))),
      );
      return managed.map((row) => row.hotelId);
    });
  }

  /** Administrators reach every hotel from the screen; from a terminal, only their own. */
  private async platformWide(actor: Actor) {
    return actor.channel !== "cli" && (await this.people.isAdmin(actor.user.id));
  }

  async list(actor: Actor) {
    const own = and(eq(members.hotelId, hotels.id), eq(members.userId, actor.user.id));
    const platformWide = await this.platformWide(actor);
    return this.db.run(platformWide ? { all: true } : { userId: actor.user.id }, async (tx) => {
      const query = tx
        .select({
          id: hotels.id,
          name: hotels.name,
          city: hotels.city,
          timezone: hotels.timezone,
          currency: hotels.currency,
          role: members.role,
        })
        .from(hotels);
      const joined = platformWide ? query.leftJoin(members, own) : query.innerJoin(members, own);
      return joined.orderBy(asc(hotels.name));
    });
  }

  /** A hotel that is not yours answers as one that does not exist. */
  async access(actor: Actor, hotelId: string) {
    const { hotel, member } = await this.db.run({ hotelId }, async (tx) => {
      const [hotel] = await tx.select().from(hotels).where(eq(hotels.id, hotelId));
      const [member] = await tx
        .select({ role: members.role })
        .from(members)
        .where(and(eq(members.hotelId, hotelId), eq(members.userId, actor.user.id)));
      return { hotel, member };
    });
    const platformWide = await this.platformWide(actor);
    if (!hotel || !(member || platformWide)) {
      throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
    }
    const role: Role | null = member?.role ?? null;
    return { hotel, role, canManage: platformWide || role === "manager" };
  }

  async assertCanManage(actor: Actor, hotelId: string) {
    const { hotel, canManage } = await this.access(actor, hotelId);
    if (!canManage) {
      throw fail(HttpStatus.FORBIDDEN, "managersOnly", "Only a manager of this hotel can do that");
    }
    return hotel;
  }

  async create(actor: Actor, input: HotelInput) {
    if (!(await this.people.isAdmin(actor.user.id))) {
      throw fail(HttpStatus.FORBIDDEN, "adminsOnly", "Only an administrator can do that");
    }
    return this.db.transaction(async (tx) => {
      const [hotel] = await this.db.run(
        { all: true },
        (scoped) => scoped.insert(hotels).values(input).returning(),
        tx,
      );
      await this.activity.record(tx, {
        userId: actor.user.id,
        actorName: actor.user.name,
        channel: actor.channel,
        clientName: actor.clientName,
        action: "hotel.created",
        detail: { hotelId: (hotel as { id: string }).id, hotel: input.name },
      });
      return hotel;
    });
  }

  async update(actor: Actor, hotelId: string, input: HotelInput) {
    await this.assertCanManage(actor, hotelId);
    await this.db.transaction(async (tx) => {
      await this.db.run(
        { hotelId },
        (scoped) => scoped.update(hotels).set(input).where(eq(hotels.id, hotelId)),
        tx,
      );
      await this.activity.record(tx, {
        userId: actor.user.id,
        actorName: actor.user.name,
        channel: actor.channel,
        clientName: actor.clientName,
        action: "hotel.updated",
        detail: { hotelId, hotel: input.name },
      });
    });
  }
}
