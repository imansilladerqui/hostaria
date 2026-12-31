import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { entries, proposals } from "./schema.js";

const PROPOSAL_TTL_MS = 30 * 60 * 1000;
const MAX_PENDING = 20;

type Entry = typeof entries.$inferInsert;
/** What a module does when a person confirms one of its proposals. */
type ConfirmHandler = (
  executor: Executor,
  actor: Actor,
  payload: Record<string, string>,
) => Promise<AfterCommit>;
/** Slow work, such as mail, that must not hold the transaction open. */
type AfterCommit = void | (() => Promise<void>);

@Injectable()
export class ActivityService {
  private readonly handlers = new Map<string, ConfirmHandler>();
  private hotelsOf: (userId: string) => Promise<string[]> = async () => [];

  constructor(@Inject(DB) private readonly db: Database) {}

  async record(executor: Executor, entry: Entry) {
    await executor.insert(entries).values(entry);
  }

  /** Registers whose hotels a person answers for: their log shows everything done in them. */
  onManagedHotels(hotelsOf: (userId: string) => Promise<string[]>) {
    this.hotelsOf = hotelsOf;
  }

  /** A person's own actions and their hotels', a page at a time. */
  async recent(userId: string, before?: Date) {
    const managed = await this.hotelsOf(userId);
    const mine = eq(entries.userId, userId);
    const theirs = managed.length
      ? or(mine, inArray(sql`${entries.detail} ->> 'hotelId'`, managed))
      : mine;
    return this.db
      .select()
      .from(entries)
      .where(and(theirs, before ? lt(entries.createdAt, before) : undefined))
      .orderBy(desc(entries.createdAt))
      .limit(50);
  }

  /** Everyone's actions, a page at a time. Who may read it is decided by the caller. */
  all(before?: Date) {
    return this.db
      .select()
      .from(entries)
      .where(before ? lt(entries.createdAt, before) : undefined)
      .orderBy(desc(entries.createdAt))
      .limit(50);
  }

  private pendingOf(userId: string) {
    return and(
      eq(proposals.userId, userId),
      eq(proposals.status, "pending"),
      gt(proposals.expiresAt, new Date()),
    );
  }

  pending(userId: string) {
    return this.db
      .select()
      .from(proposals)
      .where(this.pendingOf(userId))
      .orderBy(desc(proposals.createdAt))
      .limit(MAX_PENDING);
  }

  /** `undefined` if too many are already waiting: a looping AI cannot fill the database. */
  async propose(input: {
    userId: string;
    clientName: string;
    kind: string;
    payload: Record<string, string>;
  }) {
    // Requests nobody answered may carry personal data: they do not stay.
    await this.db.delete(proposals).where(
      // Whoever's they were.
      and(eq(proposals.status, "pending"), lt(proposals.expiresAt, new Date())),
    );
    if ((await this.pending(input.userId)).length >= MAX_PENDING) return undefined;
    const [proposal] = await this.db
      .insert(proposals)
      .values({ ...input, expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS) })
      .returning();
    return proposal;
  }

  onConfirm(kind: string, handler: ConfirmHandler) {
    this.handlers.set(kind, handler);
  }

  /** Closes a pending proposal. Only the first wins: two clicks do not apply it twice. */
  async decide(actor: Actor, id: string, status: "confirmed" | "rejected") {
    const after = await this.db.transaction(async (tx) => {
      const [proposal] = await tx
        .update(proposals)
        .set({ status })
        .where(and(eq(proposals.id, id), this.pendingOf(actor.user.id)))
        .returning();
      if (!proposal) {
        throw new HttpException(
          { code: "proposalGone", message: "That proposal is no longer pending" },
          HttpStatus.CONFLICT,
        );
      }
      // Once decided, only the summary is kept.
      const { records: _, ...kept } = proposal.payload;
      await tx.update(proposals).set({ payload: kept }).where(eq(proposals.id, id));
      if (status === "rejected") return;
      const handler = this.handlers.get(proposal.kind);
      if (!handler) throw new Error(`No module handles the proposal kind ${proposal.kind}`);
      // The log shows that an AI asked for it, and with which application.
      const origin: Actor = { ...actor, channel: "ai", clientName: proposal.clientName };
      return handler(tx, origin, proposal.payload);
    });
    await after?.();
  }
}
