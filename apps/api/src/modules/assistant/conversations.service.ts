import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import type { Usage } from "../../kernel/ai/model.js";
import { type Trace, Tracer } from "../../kernel/ai/trace.js";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import { PeopleService } from "../platform/index.js";
import { conversations, messages, traces, usage } from "./schema.js";

/** Conversations name guests: they are not kept for ever. */
const KEPT_DAYS = 90;
/** Older turns are not sent to the model again. */
const REMEMBERED = 20;
const LISTED = 20;
const TRACES = 200;

const notFound = () =>
  new HttpException({ code: "notFound", message: "Not found" }, HttpStatus.NOT_FOUND);

type Who = { userId: string; hotelId: string };

/** What is kept of talking to the assistant. The database shows each person only their own. */
@Injectable()
export class ConversationsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ConversationsService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(DB) private readonly db: Database,
    tracer: Tracer,
    people: PeopleService,
  ) {
    // Their messages go with them; what the calls cost stays.
    people.onRemoved(async (executor, userId) => {
      await executor.delete(conversations).where(eq(conversations.userId, userId));
    });
    tracer.keepWith((trace) => this.keep(trace));
  }

  onApplicationBootstrap() {
    const daily = () =>
      this.purge().catch((error: Error) => this.logger.warn(`Purge: ${error.message}`));
    this.timer = setInterval(daily, 24 * 60 * 60 * 1000).unref();
    void daily();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private run<T>(userId: string | null, work: (tx: Executor) => Promise<T>) {
    return this.db.transaction(async (tx) => {
      // Local to the transaction: nothing stays on the pooled connection.
      await tx.execute(sql`select set_config('role', 'hostaria_assistant', true),
        set_config('assistant.user_id', ${userId ?? ""}, true),
        set_config('assistant.all', ${userId ? "" : "on"}, true)`);
      return work(tx);
    });
  }

  list({ userId, hotelId }: Who) {
    return this.run(userId, (tx) =>
      tx
        .select({ id: conversations.id, title: conversations.title })
        .from(conversations)
        .where(and(eq(conversations.userId, userId), eq(conversations.hotelId, hotelId)))
        .orderBy(desc(conversations.updatedAt))
        .limit(LISTED),
    );
  }

  private async own(tx: Executor, { userId, hotelId }: Who, id: string) {
    const [found] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.id, id),
          eq(conversations.userId, userId),
          eq(conversations.hotelId, hotelId),
        ),
      );
    if (!found) throw notFound();
  }

  messages(who: Who, id: string) {
    return this.run(who.userId, async (tx) => {
      await this.own(tx, who, id);
      return tx
        .select({ role: messages.role, content: messages.content })
        .from(messages)
        .where(eq(messages.conversationId, id))
        .orderBy(asc(messages.position));
    });
  }

  /** The latest turns, to send with the next question. */
  async recent(who: Who, id: string) {
    return (await this.messages(who, id)).slice(-REMEMBERED);
  }

  /** A question and its answer, kept together. */
  add(who: Who, id: string | undefined, question: string, answer: string) {
    return this.run(who.userId, async (tx) => {
      let conversationId = id;
      if (conversationId) {
        await this.own(tx, who, conversationId);
        await tx
          .update(conversations)
          .set({ updatedAt: new Date() })
          .where(eq(conversations.id, conversationId));
      } else {
        const [created] = await tx
          .insert(conversations)
          .values({ ...who, title: question.slice(0, 60) })
          .returning({ id: conversations.id });
        conversationId = created?.id as string;
      }
      const before = await tx.$count(messages, eq(messages.conversationId, conversationId));
      const of = { conversationId, userId: who.userId };
      await tx.insert(messages).values([
        { ...of, position: before, role: "user", content: question },
        { ...of, position: before + 1, role: "assistant", content: answer },
      ]);
      return conversationId;
    });
  }

  remove(who: Who, id: string) {
    return this.run(who.userId, async (tx) => {
      await this.own(tx, who, id);
      await tx.delete(conversations).where(eq(conversations.id, id));
    });
  }

  record({ userId, hotelId }: Who, model: string, toolCalls: number, used: Usage) {
    return this.run(userId, (tx) =>
      tx.insert(usage).values({ userId, hotelId, model, toolCalls, ...used }),
    );
  }

  /** Written and read by no one person: only the platform may ask for them. */
  private keep(trace: Trace) {
    return this.run(null, (tx) => tx.insert(traces).values(trace));
  }

  latestTraces() {
    return this.run(null, (tx) =>
      tx.select().from(traces).orderBy(desc(traces.createdAt)).limit(TRACES),
    );
  }

  async purge(today = new Date()) {
    const limit = new Date(today.getTime() - KEPT_DAYS * 86_400_000);
    await this.run(null, async (tx) => {
      await tx.delete(conversations).where(lt(conversations.updatedAt, limit));
      await tx.delete(traces).where(lt(traces.createdAt, limit));
    });
  }
}
