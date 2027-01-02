import { randomBytes } from "node:crypto";
import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { Database } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { MailClient } from "../../kernel/mail/mailClient.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { ActivityService } from "../activity/index.js";
import { assertStrongPassword } from "./firstAdmin.js";
import { adminInvitationMail } from "./mails/adminInvitation.js";
import { hashPassword } from "./password.js";
import { hashToken, INVITATION_TTL_MS, PeopleService } from "./people.service.js";
import { challenges, oauthRecords, platformAdmins, users } from "./schema.js";

const MAX_SENDS_PER_HOUR = 5;

const fail = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);
const gone = () =>
  fail(
    HttpStatus.GONE,
    "invitationGone",
    "That link has expired or was already used. Ask for another one.",
  );

/** Who can administer the platform, and how a new one joins. */
@Injectable()
export class AdminsService {
  private readonly sends = new WindowCounter(60 * 60 * 1000);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly activity: ActivityService,
    private readonly mail: MailClient,
    private readonly people: PeopleService,
  ) {}

  async isAdmin(userId: string) {
    const rows = await this.db
      .select({ id: platformAdmins.userId })
      .from(platformAdmins)
      .where(eq(platformAdmins.userId, userId));
    return rows.length > 0;
  }

  async assertAdmin(userId: string) {
    if (!(await this.isAdmin(userId))) {
      throw fail(HttpStatus.FORBIDDEN, "adminsOnly", "Only an administrator can do that");
    }
  }

  list() {
    return this.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        // Still waiting to choose a password, even if the link has expired.
        invited: sql<boolean>`exists (select 1 from ${challenges} where ${challenges.userId} = ${users.id} and ${challenges.purpose} = 'invite')`,
      })
      .from(platformAdmins)
      .innerJoin(users, eq(users.id, platformAdmins.userId))
      .orderBy(asc(users.createdAt));
  }

  /**
   * The new admin chooses their own password from a one-time link, so whoever invites them never
   * knows it. Until then the account cannot sign in.
   */
  async invite(actor: Actor, input: { email: string; name: string }) {
    const token = await this.db.transaction(async (tx) => {
      const invited = await this.people.createInvited(tx, input);
      if (!invited) {
        throw fail(
          HttpStatus.CONFLICT,
          "emailTaken",
          "There is already an account with that email",
        );
      }
      await tx.insert(platformAdmins).values({ userId: invited.userId });
      await this.activity.record(tx, {
        userId: actor.user.id,
        actorName: actor.user.name,
        channel: actor.channel,
        action: "admin.invited",
        detail: { email: input.email },
      });
      return invited.token;
    });
    return { email: input.email, url: this.people.invitationUrl(token) };
  }

  /**
   * Only the token comes from the caller: who receives it and what it says are read here, so this
   * cannot be used to mail anything else to anyone else.
   */
  async sendInvitation(actor: Actor, token: string) {
    const [invitation] = await this.db
      .select({ userId: users.id, email: users.email, name: users.name })
      .from(challenges)
      .innerJoin(users, eq(users.id, challenges.userId))
      .innerJoin(platformAdmins, eq(platformAdmins.userId, users.id))
      .where(
        and(
          eq(challenges.tokenHash, hashToken(token)),
          eq(challenges.purpose, "invite"),
          gt(challenges.expiresAt, new Date()),
        ),
      );
    if (!invitation) throw gone();
    return this.deliver(actor, invitation, token);
  }

  /**
   * A new link for someone still pending, expired or not: the old one is not kept anywhere, so it
   * cannot be sent again. It stops working once the new one has left.
   */
  async resendInvitation(actor: Actor, userId: string) {
    const [invitation] = await this.db
      .select({ id: challenges.id, userId: users.id, email: users.email, name: users.name })
      .from(challenges)
      .innerJoin(users, eq(users.id, challenges.userId))
      .innerJoin(platformAdmins, eq(platformAdmins.userId, users.id))
      .where(and(eq(users.id, userId), eq(challenges.purpose, "invite")));
    if (!invitation) throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
    const token = randomBytes(32).toString("base64url");
    const delivery = await this.deliver(actor, invitation, token);
    await this.db
      .update(challenges)
      .set({ tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITATION_TTL_MS) })
      .where(eq(challenges.id, invitation.id));
    return delivery;
  }

  private async deliver(
    actor: Actor,
    invitation: { userId: string; email: string; name: string },
    token: string,
  ) {
    if (this.sends.increment(invitation.userId) > MAX_SENDS_PER_HOUR) {
      throw fail(
        HttpStatus.TOO_MANY_REQUESTS,
        "tooManyAttempts",
        "Already sent several times. Try again later.",
      );
    }
    const delivery = await this.mail.send(
      adminInvitationMail({
        to: invitation.email,
        name: invitation.name,
        inviterName: actor.user.name,
        link: this.people.invitationUrl(token),
        // Someone new has not chosen yet: the language of whoever invites them.
        language: await this.people.languageOf(actor.user.id),
      }),
    );
    await this.activity.record(this.db, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      action: "admin.invitationSent",
      detail: { email: invitation.email },
    });
    return delivery;
  }

  /**
   * Deletes the account, its sessions and passkeys, and what applications held for it. Nobody can
   * remove themselves, so there is always one administrator left.
   */
  async remove(actor: Actor, userId: string) {
    if (userId === actor.user.id) {
      throw fail(HttpStatus.CONFLICT, "notYourself", "You cannot remove yourself");
    }
    await this.db.transaction(async (tx) => {
      // Two administrators removing each other at once: the second one waits, then finds it is out.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hostaria:admins'))`);
      const rows = await tx.select({ id: platformAdmins.userId }).from(platformAdmins);
      const ids = rows.map((row) => row.id);
      if (!ids.includes(actor.user.id) || !ids.includes(userId)) {
        throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
      }
      await tx.delete(oauthRecords).where(sql`${oauthRecords.payload}->>'accountId' = ${userId}`);
      await this.people.announceRemoved(tx, userId);
      const [user] = await tx.delete(users).where(eq(users.id, userId)).returning();
      await this.activity.record(tx, {
        userId: actor.user.id,
        actorName: actor.user.name,
        channel: actor.channel,
        action: "admin.removed",
        detail: { email: user?.email ?? "" },
      });
    });
  }

  async cancel(actor: Actor, userId: string) {
    await this.db.transaction(async (tx) => {
      const [admin] = await tx
        .select({ id: platformAdmins.userId })
        .from(platformAdmins)
        .where(eq(platformAdmins.userId, userId));
      if (!admin) throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
      const pending = await tx
        .delete(challenges)
        .where(and(eq(challenges.userId, userId), eq(challenges.purpose, "invite")))
        .returning({ id: challenges.id });
      if (pending.length === 0) throw fail(HttpStatus.NOT_FOUND, "notFound", "Not found");
      await this.people.announceRemoved(tx, userId);
      const [user] = await tx.delete(users).where(eq(users.id, userId)).returning();
      await this.activity.record(tx, {
        userId: actor.user.id,
        actorName: actor.user.name,
        channel: actor.channel,
        action: "admin.invitationCancelled",
        detail: { email: user?.email ?? "" },
      });
    });
  }

  async accept(token: string, password: string) {
    const [invitation] = await this.db
      .select({ id: challenges.id, userId: users.id, email: users.email, name: users.name })
      .from(challenges)
      .innerJoin(users, eq(users.id, challenges.userId))
      .where(
        and(
          eq(challenges.tokenHash, hashToken(token)),
          eq(challenges.purpose, "invite"),
          gt(challenges.expiresAt, new Date()),
        ),
      );
    if (!invitation) throw gone();
    try {
      assertStrongPassword(password, invitation.email);
    } catch (error) {
      throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "weakPassword", (error as Error).message);
    }
    const passwordHash = await hashPassword(password);
    await this.db.transaction(async (tx) => {
      const used = await tx
        .delete(challenges)
        .where(eq(challenges.id, invitation.id))
        .returning({ id: challenges.id });
      if (used.length === 0) throw gone();
      await tx.update(users).set({ passwordHash }).where(eq(users.id, invitation.userId));
      const [admin] = await tx
        .select({ id: platformAdmins.userId })
        .from(platformAdmins)
        .where(eq(platformAdmins.userId, invitation.userId));
      await this.activity.record(tx, {
        userId: invitation.userId,
        actorName: invitation.name,
        channel: "ui",
        action: admin ? "admin.joined" : "staff.joined",
        detail: {},
      });
    });
  }
}
