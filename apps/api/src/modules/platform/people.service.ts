import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray } from "drizzle-orm";
import type { Env } from "../../kernel/config/env.js";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB, ENV } from "../../kernel/db/tokens.js";
import { hashPassword } from "./password.js";
import { challenges, platformAdmins, users } from "./schema.js";

export const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

type RemovedHandler = (executor: Executor, userId: string) => Promise<void>;

/** What other modules may know and do about people. */
@Injectable()
export class PeopleService {
  private readonly removedHandlers: RemovedHandler[] = [];

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** A module that keeps something about a person cleans it up when the account goes. */
  onRemoved(handler: RemovedHandler) {
    this.removedHandlers.push(handler);
  }

  async announceRemoved(executor: Executor, userId: string) {
    for (const handler of this.removedHandlers) await handler(executor, userId);
  }

  async isAdmin(userId: string) {
    const rows = await this.db
      .select({ id: platformAdmins.userId })
      .from(platformAdmins)
      .where(eq(platformAdmins.userId, userId));
    return rows.length > 0;
  }

  /** `invited`: has not chosen a password yet, even if the link has expired. */
  async byIds(ids: string[], executor: Executor = this.db) {
    if (ids.length === 0) return [];
    const people = await executor
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(inArray(users.id, ids));
    const pending = await executor
      .select({ userId: challenges.userId })
      .from(challenges)
      .where(and(inArray(challenges.userId, ids), eq(challenges.purpose, "invite")));
    const waiting = new Set(pending.map((row) => row.userId));
    return people.map((person) => ({ ...person, invited: waiting.has(person.id) }));
  }

  /** The language their account reads in, for what is mailed to them. */
  async languageOf(userId: string, executor: Executor = this.db): Promise<"en" | "es"> {
    const [user] = await executor
      .select({ language: users.language })
      .from(users)
      .where(eq(users.id, userId));
    return user?.language ?? "en";
  }

  async idByEmail(executor: Executor, email: string) {
    const [user] = await executor
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email));
    return user?.id;
  }

  /**
   * A new account that cannot sign in until its owner chooses a password from a one-time link.
   * `undefined` if the email already has an account.
   */
  async createInvited(executor: Executor, input: { email: string; name: string }) {
    const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
    const [user] = await executor
      .insert(users)
      .values({ ...input, passwordHash })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!user) return undefined;
    const token = randomBytes(32).toString("base64url");
    await executor.insert(challenges).values({
      userId: user.id,
      purpose: "invite",
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
    });
    return { userId: user.id, token };
  }

  /**
   * A one-time link to choose a new password, for someone who already has an account. It is only
   * ever mailed to them: whoever holds it can take the account over.
   */
  async passwordLink(executor: Executor, userId: string) {
    const token = randomBytes(32).toString("base64url");
    await executor.insert(challenges).values({
      userId,
      purpose: "reset",
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
    });
    return `${this.env.PUBLIC_URL}/reset#${token}`;
  }

  newToken() {
    return randomBytes(32).toString("base64url");
  }

  /** Makes this the link of a pending invitation; the previous one stops working. */
  async replaceInvitation(userId: string, token: string) {
    await this.db
      .update(challenges)
      .set({ tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITATION_TTL_MS) })
      .where(and(eq(challenges.userId, userId), eq(challenges.purpose, "invite")));
  }

  /** Deletes an account nobody ever joined, so the email is free again. Administrators stay. */
  async discardInvited(executor: Executor, userId: string) {
    const [person] = await this.byIds([userId], executor);
    if (!person?.invited) return;
    const [admin] = await executor
      .select({ id: platformAdmins.userId })
      .from(platformAdmins)
      .where(eq(platformAdmins.userId, userId));
    if (!admin) await executor.delete(users).where(eq(users.id, userId));
  }

  invitationUrl(token: string) {
    // The token goes after `#`: browsers never send that part, so it stays out of server logs.
    return `${this.env.PUBLIC_URL}/invitation#${token}`;
  }
}
