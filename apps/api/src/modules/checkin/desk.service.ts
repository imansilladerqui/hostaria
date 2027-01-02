import { HttpException, HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Executor } from "../../kernel/db/client.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { StaysService } from "../hotels/index.js";
import { InvitationsService } from "./invitations.service.js";
import { KeysService } from "./keys.service.js";
import { cleanLogo } from "./logo.js";
import { registrations, settings, travellers } from "./schema.js";
import { CheckinDb } from "./scope.js";
import { ageOn, DOCUMENT_AGE, type SettingsInput } from "./traveller.js";

const fail = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);
const notFound = () => fail(HttpStatus.NOT_FOUND, "notFound", "Not found");

const SEND_LINK = "send_checkin_link";

/**
 * The hotel's side of online check-in. Everyone at the hotel sees arrivals, sends links and reads
 * what guests filled in; turning it on is a manager's decision.
 */
@Injectable()
export class DeskService implements OnModuleInit {
  constructor(
    private readonly db: CheckinDb,
    private readonly stays: StaysService,
    private readonly invitations: InvitationsService,
    private readonly activity: ActivityService,
    private readonly keys: KeysService,
  ) {}

  async overview(actor: Actor, hotelId: string) {
    const { hotel, canManage } = await this.stays.access(actor, hotelId);
    const stays = await this.stays.current(hotelId);
    const { states, people } = await this.db.run({ hotelId }, async (tx) => ({
      states: await tx.select().from(registrations).where(eq(registrations.hotelId, hotelId)),
      people: await tx
        .select({ bookingId: travellers.bookingId })
        .from(travellers)
        .where(eq(travellers.hotelId, hotelId)),
    }));
    const stateOf = new Map(states.map((state) => [state.bookingId, state]));
    const counts = Map.groupBy(people, (person) => person.bookingId);
    // Keys open the hotel's API: only who manages it sees them.
    const keys = canManage ? await this.keys.list(hotelId) : [];
    return {
      name: hotel.name,
      hotelId,
      canManage,
      keys,
      settings: await this.invitations.settingsOf(hotelId),
      stays: stays.map((stay) => {
        const state = stateOf.get(stay.bookingId);
        const progress = state?.submittedAt ? "done" : state?.invitedAt ? "sent" : "pending";
        return {
          bookingId: stay.bookingId,
          guest: stay.guest.name,
          email: stay.guest.email,
          code: stay.code,
          room: stay.room.number,
          checkIn: stay.checkIn,
          status: stay.status,
          progress: progress as "done" | "sent" | "pending",
          travellers: counts.get(stay.bookingId)?.length ?? 0,
          arrivalTime: state?.arrivalTime ?? null,
        };
      }),
    };
  }

  async configure(actor: Actor, hotelId: string, input: SettingsInput) {
    const { name } = await this.stays.assertCanManage(actor, hotelId);
    await this.change(actor, hotelId, name, async (tx) => {
      await tx
        .insert(settings)
        .values({ hotelId, ...input })
        .onConflictDoUpdate({ target: settings.hotelId, set: input });
    });
  }

  async setLogo(actor: Actor, hotelId: string, image: string | null) {
    const { name } = await this.stays.assertCanManage(actor, hotelId);
    const logo = image === null ? null : await cleanLogo(Buffer.from(image, "base64"));
    await this.change(actor, hotelId, name, async (tx) => {
      await tx
        .insert(settings)
        .values({ hotelId, logo })
        .onConflictDoUpdate({ target: settings.hotelId, set: { logo } });
    });
  }

  async createKey(actor: Actor, hotelId: string, keyName: string) {
    const { name } = await this.stays.assertCanManage(actor, hotelId);
    return this.db.transaction(async (tx) => {
      const key = await this.keys.create(hotelId, keyName, tx);
      const detail = { hotelId, hotel: name, item: keyName };
      await this.log(tx, actor, "checkin.keyCreated", detail);
      return { key };
    });
  }

  async removeKey(actor: Actor, hotelId: string, id: string) {
    const { name } = await this.stays.assertCanManage(actor, hotelId);
    await this.db.transaction(async (tx) => {
      const removed = await this.keys.remove(hotelId, id, tx);
      if (!removed) throw notFound();
      const detail = { hotelId, hotel: name, item: removed };
      await this.log(tx, actor, "checkin.keyRemoved", detail);
    });
  }

  /** A change to this module's settings, on record or not at all. */
  private change(
    actor: Actor,
    hotelId: string,
    hotel: string,
    write: (tx: Executor) => Promise<void>,
  ) {
    return this.db.transaction(async (tx) => {
      await this.db.run({ hotelId }, write, tx);
      await this.log(tx, actor, "checkin.configured", { hotelId, hotel });
    });
  }

  /** What the guest filled in, whole: the desk checks it against the document and prints it. */
  async registration(actor: Actor, hotelId: string, bookingId: string) {
    const { hotel } = await this.stays.access(actor, hotelId);
    const stay = await this.stays.find(hotelId, bookingId);
    if (!stay) throw notFound();
    const people = await this.db.run({ hotelId }, (tx) =>
      tx
        .select()
        .from(travellers)
        .where(eq(travellers.bookingId, bookingId))
        .orderBy(asc(travellers.position)),
    );
    return {
      hotel: { name: hotel.name, city: hotel.city },
      code: stay.code,
      room: stay.room.number,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      travellers: people.map(({ hotelId: _, bookingId: __, position: ___, ...person }) => ({
        ...person,
        signs: ageOn(person.birthDate, stay.checkIn) >= DOCUMENT_AGE,
      })),
    };
  }

  onModuleInit() {
    // The email leaves after the confirmation is recorded.
    this.activity.onConfirm(SEND_LINK, async (_tx, actor, payload) => {
      const hotelId = String(payload.hotelId);
      const bookingId = z.uuid().parse(payload.bookingId);
      await this.stays.access(actor, hotelId);
      return async () => {
        await this.share(actor, hotelId, bookingId, true);
      };
    });
  }

  /** What `share` would refuse is said now, not after the person confirms. */
  private async linkable(actor: Actor, hotelId: string, bookingId: string) {
    const { hotel } = await this.stays.access(actor, hotelId);
    if (!(await this.invitations.settingsOf(hotelId)).enabled) {
      throw fail(HttpStatus.CONFLICT, "notEnabled", "Online check-in is off for this hotel");
    }
    const stay = await this.stays.find(hotelId, bookingId);
    if (!stay) throw notFound();
    if (stay.status !== "confirmed") {
      throw fail(HttpStatus.CONFLICT, "closed", "Online check-in is closed for this booking");
    }
    return { hotel, stay };
  }

  /** Sending the link asked for by talking: it waits for a person to confirm it. */
  async proposeLink(actor: Actor, hotelId: string, bookingId: string) {
    const { hotel, stay } = await this.linkable(actor, hotelId, bookingId);
    if (!stay.guest.email) {
      throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "noEmail", "This guest has no email");
    }
    const proposal = await this.activity.propose({
      userId: actor.user.id,
      clientName: actor.clientName ?? "Application",
      kind: SEND_LINK,
      payload: {
        hotelId,
        hotel: hotel.name,
        bookingId,
        guest: stay.guest.name,
        room: stay.room.number,
      },
    });
    if (!proposal) {
      throw fail(HttpStatus.CONFLICT, "tooMany", "There are too many unconfirmed changes.");
    }
    return { proposed: "Waiting for a person to confirm it. Nothing was sent yet." };
  }

  /** A link for one booking: emailed, or handed to the desk to pass on however it likes. */
  async share(actor: Actor, hotelId: string, bookingId: string, send: boolean) {
    const { hotel, stay } = await this.linkable(actor, hotelId, bookingId);
    // A link opens the guest's details, so who took one is on record.
    const record = () =>
      this.db.transaction((tx) =>
        this.log(tx, actor, "checkin.linkShared", {
          hotelId,
          hotel: hotel.name,
          item: `room ${stay.room.number}, ${stay.checkIn} to ${stay.checkOut}`,
        }),
      );
    if (!send) {
      await record();
      return { url: await this.invitations.link(hotelId, bookingId) };
    }
    if (!(await this.invitations.send(hotelId, stay, "invite"))) {
      throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "noEmail", "This guest has no email");
    }
    await this.invitations.claim(hotelId, bookingId, "invite");
    await record();
    return {};
  }

  private log(
    tx: Executor,
    actor: Actor,
    action: string,
    detail: { hotelId: string; hotel: string; item?: string },
  ) {
    return this.activity.record(tx, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      action,
      detail: detail as Record<string, string>,
    });
  }
}
