import { HttpException, HttpStatus, Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { PersonalData } from "../../kernel/ai/privacy.js";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { StaysService } from "../hotels/index.js";
import { PeopleService } from "../platform/index.js";
import { memories } from "./schema.js";

/** Every note is sent with every question: few and short. */
const MAX_NOTES = 20;
export const MAX_NOTE_CHARS = 300;

const refused = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);

/** A person's notes. Nobody else reads or removes them, and the database sees to it. */
@Injectable()
export class MemoriesService implements OnModuleInit {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly stays: StaysService,
    private readonly people: PeopleService,
  ) {}

  onModuleInit() {
    this.people.onRemoved(async (executor, userId) => {
      await executor.delete(memories).where(eq(memories.userId, userId));
    });
  }

  private run<T>(userId: string, work: (tx: Executor) => Promise<T>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', 'hostaria_assistant', true),
        set_config('assistant.user_id', ${userId}, true)`);
      return work(tx);
    });
  }

  private of(userId: string, hotelId: string) {
    return and(eq(memories.userId, userId), eq(memories.hotelId, hotelId));
  }

  /** Why a note cannot be kept, if it cannot. */
  async problem(hotelId: string, note: string) {
    // The same eye that hides data from the model. A first name on its own passes it.
    const privacy = new PersonalData(await this.stays.guestNames(hotelId));
    return privacy.hideText(note) === note ? undefined : "Guests' data is not kept in memory.";
  }

  async list(actor: Actor, hotelId: string) {
    await this.stays.access(actor, hotelId);
    return this.run(actor.user.id, (tx) =>
      tx
        .select({ id: memories.id, note: memories.note })
        .from(memories)
        .where(this.of(actor.user.id, hotelId))
        .orderBy(asc(memories.createdAt)),
    );
  }

  async add(actor: Actor, hotelId: string, note: string) {
    await this.stays.access(actor, hotelId);
    const why = await this.problem(hotelId, note);
    if (why) throw refused(HttpStatus.UNPROCESSABLE_ENTITY, "personalData", why);
    const userId = actor.user.id;
    return this.run(userId, async (tx) => {
      if ((await tx.$count(memories, this.of(userId, hotelId))) >= MAX_NOTES) {
        const message = `Only ${MAX_NOTES} notes are kept. Remove one first.`;
        throw refused(HttpStatus.CONFLICT, "tooMany", message);
      }
      const [kept] = await tx
        .insert(memories)
        .values({ userId, hotelId, note })
        .returning({ id: memories.id, note: memories.note });
      return kept as { id: string; note: string };
    });
  }

  async remove(actor: Actor, hotelId: string, id: string) {
    await this.stays.access(actor, hotelId);
    await this.run(actor.user.id, async (tx) => {
      const gone = await tx
        .delete(memories)
        .where(and(eq(memories.id, id), this.of(actor.user.id, hotelId)))
        .returning({ id: memories.id });
      if (!gone.length) throw refused(HttpStatus.NOT_FOUND, "notFound", "Not found");
    });
  }
}
