import { createHash, randomBytes } from "node:crypto";
import { HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor, User } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { LoginThrottle } from "./loginThrottle.js";
import { getDummyHash, hashPassword, verifyPassword } from "./password.js";
import { sessions, users } from "./schema.js";

/** For this long after signing in, changing how one signs in does not ask for the password again. */
const RECENT_SIGN_IN_MS = 10 * 60 * 1000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const userColumns = { id: users.id, email: users.email, name: users.name };

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly throttle: LoginThrottle,
    private readonly activity: ActivityService,
  ) {}

  /** Same error and same timing if the email does not exist: does not reveal which accounts exist. */
  async login(input: { email: string; password: string; ip: string }) {
    this.throttle.assertAllowed(input.email, input.ip);
    const [user] = await this.db.select().from(users).where(eq(users.email, input.email));
    const valid = await verifyPassword(
      user?.passwordHash ?? (await getDummyHash()),
      input.password,
    );
    if (!user || !valid) {
      this.throttle.recordFailure(input.email, input.ip);
      await this.recordFailedSignIn(user, input.ip);
      throw new HttpException(
        { code: "badCredentials", message: "Wrong email or password" },
        HttpStatus.UNAUTHORIZED,
      );
    }
    this.throttle.recordSuccess(input.email, input.ip);
    return { id: user.id, email: user.email, name: user.name };
  }

  /** Asked again before changing how one signs in: a stolen session alone is not enough. */
  async confirmPassword(user: User, password: string, ip: string) {
    this.throttle.assertAllowed(user.email, ip);
    const [row] = await this.db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, user.id));
    if (!row || !(await verifyPassword(row.passwordHash, password))) {
      this.throttle.recordFailure(user.email, ip);
      await this.recordFailedSignIn(user, ip);
      throw new HttpException(
        { code: "badPassword", message: "Wrong password" },
        HttpStatus.FORBIDDEN,
      );
    }
    this.throttle.recordSuccess(user.email, ip);
  }

  /** The address goes to the server log; the owner of a real account also sees it in theirs. */
  private async recordFailedSignIn(user: User | undefined, ip: string) {
    this.logger.warn(`Failed sign-in from ${ip}`);
    if (!user) return;
    await this.activity.record(this.db, {
      userId: user.id,
      actorName: user.name,
      channel: "ui",
      action: "session.failed",
      detail: {},
    });
  }

  async setPassword(executor: Executor, userId: string, password: string) {
    await executor
      .update(users)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(users.id, userId));
  }

  async lookOf(userId: string) {
    const [look] = await this.db
      .select({ language: users.language, theme: users.theme })
      .from(users)
      .where(eq(users.id, userId));
    return look ?? { language: null, theme: null };
  }

  async chooseLook(userId: string, look: { language?: "en" | "es"; theme?: "light" | "dark" }) {
    await this.db.update(users).set(look).where(eq(users.id, userId));
  }

  findByEmail(email: string) {
    return this.db.select(userColumns).from(users).where(eq(users.email, email));
  }

  async endAllSessions(executor: Executor, userId: string) {
    await executor.delete(sessions).where(eq(sessions.userId, userId));
  }

  async signedInRecently(sessionId: string | undefined) {
    if (!sessionId) return false;
    const [session] = await this.db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          eq(sessions.id, sessionId),
          gt(sessions.createdAt, new Date(Date.now() - RECENT_SIGN_IN_MS)),
        ),
      );
    return !!session;
  }

  /** A password, or a sign-in just done: an old session left open is not enough. */
  async confirmIdentity(actor: Actor, password: string | undefined, ip: string) {
    if (password) return this.confirmPassword(actor.user, password, ip);
    if (await this.signedInRecently(actor.sessionId)) return;
    throw new HttpException(
      { code: "passwordNeeded", message: "Enter your password to continue" },
      HttpStatus.FORBIDDEN,
    );
  }

  async startSession(userId: string, userAgent: string) {
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(sessions).values({
      tokenHash: hashToken(token),
      userId,
      userAgent: userAgent.slice(0, 200),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
    const user = await this.findUser(userId);
    await this.activity.record(this.db, {
      userId,
      actorName: user?.name ?? "",
      channel: "ui",
      action: "session.started",
      detail: {},
    });
    return token;
  }

  async userFromSession(token: string) {
    const [row] = await this.db
      .select({ ...userColumns, sessionId: sessions.id })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
    return row;
  }

  async findUser(id: string): Promise<User | undefined> {
    const [user] = await this.db.select(userColumns).from(users).where(eq(users.id, id));
    return user;
  }

  async rename(executor: Executor, userId: string, name: string) {
    await executor.update(users).set({ name }).where(eq(users.id, userId));
  }

  listSessions(userId: string) {
    return this.db
      .select({
        id: sessions.id,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
      })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.createdAt));
  }

  /** Sessions opened with less proof than is now required. */
  async endOtherSessions(executor: Executor, userId: string, keepSessionId: string) {
    await executor
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)));
  }

  async endSession(userId: string, sessionId: string) {
    const ended = await this.db
      .delete(sessions)
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
      .returning({ id: sessions.id });
    return ended.length > 0;
  }
}
