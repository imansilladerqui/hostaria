import { HttpException, HttpStatus, Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { Env } from "../../kernel/config/env.js";
import type { Executor } from "../../kernel/db/client.js";
import { ENV } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { type Mail, MailClient } from "../../kernel/mail/mailClient.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { ActivityService } from "../activity/index.js";
import { PeopleService } from "../platform/index.js";
import { type StaffInput, staffSchema } from "./hotel.js";
import { fail, HotelsService } from "./hotels.service.js";
import { staffAddedMail, staffInvitationMail } from "./mails/staffInvitation.js";
import { members } from "./schema.js";
import { HotelsDb } from "./scope.js";

export const INVITE_STAFF = "invite_staff";
const MAX_INVITES_PER_HOUR = 20;
const MAX_SENDS_PER_HOUR = 5;

const tooMany = () =>
  fail(HttpStatus.TOO_MANY_REQUESTS, "tooManyAttempts", "Too many invitations. Try again later.");

/** The team of a hotel. */
@Injectable()
export class StaffService implements OnModuleInit {
  private readonly invites = new WindowCounter(60 * 60 * 1000);
  private readonly sends = new WindowCounter(60 * 60 * 1000);

  constructor(
    private readonly db: HotelsDb,
    @Inject(ENV) private readonly env: Env,
    private readonly hotels: HotelsService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly mail: MailClient,
  ) {}

  onModuleInit() {
    this.people.onRemoved(async (executor, userId) => {
      await this.db.run(
        { all: true },
        (tx) => tx.delete(members).where(eq(members.userId, userId)),
        executor,
      );
    });
    // Asked by an AI and confirmed on screen. Permission is checked again at this moment.
    this.activity.onConfirm(INVITE_STAFF, async (tx, actor, payload) => {
      const hotel = await this.hotels.assertCanManage(actor, String(payload.hotelId));
      const { send } = await this.add(tx, actor, hotel, staffSchema.parse(payload));
      return async () => {
        await send();
      };
    });
  }

  async team(actor: Actor, hotelId: string) {
    await this.hotels.assertCanManage(actor, hotelId);
    const { hotel, role, canManage } = await this.hotels.access(actor, hotelId);
    const rows = await this.db.run({ hotelId }, (tx) =>
      tx
        .select({ userId: members.userId, role: members.role })
        .from(members)
        .where(eq(members.hotelId, hotelId))
        .orderBy(asc(members.createdAt)),
    );
    const people = await this.people.byIds(rows.map((row) => row.userId));
    const team = rows.flatMap((row) => {
      const person = people.find((candidate) => candidate.id === row.userId);
      return person ? [{ ...person, role: row.role }] : [];
    });
    return { ...hotel, role, canManage, team };
  }

  /**
   * Adds someone to the team and mails them. The link to choose a password is returned to
   * administrators on screen only: whoever holds it can open an account under that email.
   */
  async invite(actor: Actor, hotelId: string, input: StaffInput) {
    const hotel = await this.hotels.assertCanManage(actor, hotelId);
    const added = await this.db.transaction((tx) => this.add(tx, actor, hotel, input));
    const delivery = await added.send().catch((error: unknown) => {
      if (!(error instanceof HttpException)) throw error;
      throw fail(
        HttpStatus.BAD_GATEWAY,
        "mailFailed",
        `${input.email} is on the team, but the email could not be sent. Use Resend.`,
      );
    });
    const showLink =
      added.url && actor.channel === "ui" && (await this.people.isAdmin(actor.user.id));
    return { ...delivery, email: input.email, ...(showLink ? { url: added.url } : {}) };
  }

  private async add(
    executor: Executor,
    actor: Actor,
    hotel: { id: string; name: string },
    input: StaffInput,
  ) {
    if (this.invites.increment(actor.user.id) > MAX_INVITES_PER_HOUR) throw tooMany();
    const invited = await this.people.createInvited(executor, input);
    const userId = invited?.userId ?? (await this.people.idByEmail(executor, input.email));
    if (!userId) throw new Error("Could not find the account");
    const added = await this.db.run(
      { hotelId: hotel.id },
      (tx) =>
        tx
          .insert(members)
          .values({ hotelId: hotel.id, userId, role: input.role })
          .onConflictDoNothing()
          .returning({ userId: members.userId }),
      executor,
    );
    if (added.length === 0) {
      throw fail(HttpStatus.CONFLICT, "alreadyOnTeam", "That person is already on the team");
    }
    await this.log(executor, actor, "staff.invited", input.email, hotel);
    const url = invited ? this.people.invitationUrl(invited.token) : undefined;
    const content = {
      to: input.email,
      name: input.name,
      inviterName: actor.user.name,
      hotel: hotel.name,
      role: input.role,
      // Someone new has not chosen yet: the language of whoever invites them.
      language: await this.people.languageOf(invited ? actor.user.id : userId, executor),
    };
    const message: Mail = url
      ? staffInvitationMail({ ...content, link: url })
      : staffAddedMail({
          ...content,
          signIn: `${this.env.PUBLIC_URL}/login`,
          // Mailed only: unlike `url`, it is never shown to whoever invites.
          link: await this.people.passwordLink(executor, userId),
        });
    return { url, send: () => this.mail.send(message) };
  }

  /** A new link for someone still pending: the previous one stops working. */
  async resend(actor: Actor, hotelId: string, userId: string) {
    const hotel = await this.hotels.assertCanManage(actor, hotelId);
    const member = await this.member(hotelId, userId);
    const [person] = await this.people.byIds([userId]);
    if (!person?.invited) throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
    if (this.sends.increment(userId) > MAX_SENDS_PER_HOUR) throw tooMany();
    const token = this.people.newToken();
    // Sent before it is stored: if it cannot be sent, the old link keeps working.
    const delivery = await this.mail.send(
      staffInvitationMail({
        to: person.email,
        name: person.name,
        inviterName: actor.user.name,
        hotel: hotel.name,
        role: member.role,
        link: this.people.invitationUrl(token),
        language: await this.people.languageOf(actor.user.id),
      }),
    );
    await this.people.replaceInvitation(userId, token);
    await this.db.transaction((tx) =>
      this.log(tx, actor, "staff.invitationSent", person.email, hotel),
    );
    return { ...delivery, email: person.email };
  }

  /** Nobody removes themselves, so a manager cannot lock the hotel out by mistake. */
  async remove(actor: Actor, hotelId: string, userId: string) {
    const hotel = await this.hotels.assertCanManage(actor, hotelId);
    if (userId === actor.user.id) {
      throw fail(HttpStatus.CONFLICT, "notYourself", "You cannot remove yourself");
    }
    await this.member(hotelId, userId);
    const [person] = await this.people.byIds([userId]);
    await this.db.transaction(async (tx) => {
      await this.db.run(
        { hotelId },
        (scoped) =>
          scoped
            .delete(members)
            .where(and(eq(members.hotelId, hotelId), eq(members.userId, userId))),
        tx,
      );
      const elsewhere = await this.db.run(
        { userId },
        (scoped) => scoped.select().from(members).where(eq(members.userId, userId)).limit(1),
        tx,
      );
      if (elsewhere.length === 0) await this.people.discardInvited(tx, userId);
      await this.log(tx, actor, "staff.removed", person?.email ?? "", hotel);
    });
  }

  private async member(hotelId: string, userId: string) {
    const [member] = await this.db.run({ hotelId }, (tx) =>
      tx
        .select()
        .from(members)
        .where(and(eq(members.hotelId, hotelId), eq(members.userId, userId))),
    );
    if (!member) throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
    return member;
  }

  private log(
    executor: Executor,
    actor: Actor,
    action: string,
    email: string,
    hotel: { id: string; name: string },
  ) {
    return this.activity.record(executor, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      clientName: actor.clientName,
      action,
      detail: { email, hotelId: hotel.id, hotel: hotel.name },
    });
  }
}
