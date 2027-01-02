import { createHash, randomBytes } from "node:crypto";
import { HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq, gt, inArray } from "drizzle-orm";
import type { Env } from "../../kernel/config/env.js";
import type { Database } from "../../kernel/db/client.js";
import { DB, ENV } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { MailClient } from "../../kernel/mail/mailClient.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { ActivityService } from "../activity/index.js";
import { AccountsService } from "./accounts.service.js";
import { assertStrongPassword } from "./firstAdmin.js";
import { passwordChangedMail } from "./mails/passwordChanged.js";
import { passwordResetMail } from "./mails/passwordReset.js";
import { challenges, users } from "./schema.js";

const RESET_TTL_MS = 60 * 60 * 1000;
const MAX_REQUESTS_PER_EMAIL = 3;
const MAX_REQUESTS_PER_IP = 10;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const fail = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);
const gone = () =>
  fail(HttpStatus.GONE, "linkGone", "That link has expired or was already used. Ask for another.");

/** Changing a password, and getting a new one when it is forgotten. */
@Injectable()
export class PasswordsService {
  private readonly logger = new Logger(PasswordsService.name);
  private readonly requests = new WindowCounter(60 * 60 * 1000);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly accounts: AccountsService,
    private readonly activity: ActivityService,
    private readonly mail: MailClient,
  ) {}

  private assertStrong(password: string, email: string) {
    try {
      assertStrongPassword(password, email);
    } catch (error) {
      throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "weakPassword", (error as Error).message);
    }
  }

  /** The caller has already proven who they are. Other browsers are signed out. */
  async change(actor: Actor, password: string) {
    this.assertStrong(password, actor.user.email);
    await this.db.transaction(async (tx) => {
      await this.accounts.setPassword(tx, actor.user.id, password);
      if (actor.sessionId) {
        await this.accounts.endOtherSessions(tx, actor.user.id, actor.sessionId);
      }
      await tx
        .delete(challenges)
        .where(and(eq(challenges.userId, actor.user.id), eq(challenges.purpose, "reset")));
      await this.activity.record(tx, {
        userId: actor.user.id,
        actorName: actor.user.name,
        channel: actor.channel,
        action: "password.changed",
        detail: {},
      });
    });
    this.notifyChange(actor.user);
  }

  /** Never awaited: the password is already changed, whether or not the notice can leave. */
  private notifyChange({ id, email, name }: { id: string; email: string; name: string }) {
    const link = `${this.env.PUBLIC_URL}/forgot`;
    void this.accounts
      .lookOf(id)
      .then(({ language }) =>
        this.mail.send(passwordChangedMail({ to: email, name, link, language: language ?? "en" })),
      )
      .catch((error: Error) => this.logger.warn(`Change notice not sent: ${error.message}`));
  }

  /**
   * Returns at once and the same way for any email: neither the answer nor its timing says who has
   * an account.
   */
  requestReset(email: string, ip: string) {
    const overEmail = this.requests.increment(`email:${email}`) > MAX_REQUESTS_PER_EMAIL;
    const overIp = this.requests.increment(`ip:${ip}`) > MAX_REQUESTS_PER_IP;
    if (overEmail || overIp) return;
    void this.sendReset(email).catch((error: Error) =>
      this.logger.warn(`Reset not sent: ${error.message}`),
    );
  }

  private async sendReset(email: string) {
    const [user] = await this.accounts.findByEmail(email);
    if (!user) return;
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(challenges).values({
      userId: user.id,
      purpose: "reset",
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    });
    // After `#`, so the token never reaches server logs.
    const link = `${this.env.PUBLIC_URL}/reset#${token}`;
    const { language } = await this.accounts.lookOf(user.id);
    await this.mail.send(
      passwordResetMail({ to: user.email, name: user.name, link, language: language ?? "en" }),
    );
  }

  async reset(token: string, password: string) {
    const [link] = await this.db
      .select({ id: challenges.id, userId: users.id, email: users.email, name: users.name })
      .from(challenges)
      .innerJoin(users, eq(users.id, challenges.userId))
      .where(
        and(
          eq(challenges.tokenHash, hashToken(token)),
          eq(challenges.purpose, "reset"),
          gt(challenges.expiresAt, new Date()),
        ),
      );
    if (!link) throw gone();
    this.assertStrong(password, link.email);
    await this.db.transaction(async (tx) => {
      const used = await tx.delete(challenges).where(eq(challenges.id, link.id)).returning();
      if (used.length === 0) throw gone();
      await this.accounts.setPassword(tx, link.userId, password);
      await this.accounts.endAllSessions(tx, link.userId);
      // Other reset links die too, and so does an invitation: this account now has its password.
      await tx
        .delete(challenges)
        .where(
          and(eq(challenges.userId, link.userId), inArray(challenges.purpose, ["reset", "invite"])),
        );
      await this.activity.record(tx, {
        userId: link.userId,
        actorName: link.name,
        channel: "ui",
        action: "password.reset",
        detail: {},
      });
    });
    this.notifyChange(link);
  }
}
