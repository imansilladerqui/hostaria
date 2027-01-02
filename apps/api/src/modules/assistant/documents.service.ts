import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { GuestKnowledge } from "../../kernel/ai/knowledge.js";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { StaysService } from "../hotels/index.js";
import { anyWordOf, chunksOf } from "./chunks.js";
import { chunks, documents } from "./schema.js";

const MAX_DOCUMENTS = 50;
const FOUND = 4;

export type DocumentInput = { title: string; content: string; forGuests: boolean };

const forGuests = eq(documents.forGuests, true);

const notFound = () =>
  new HttpException({ code: "notFound", message: "Not found" }, HttpStatus.NOT_FOUND);

/**
 * A hotel's documents. Its people read them; its managers write them. The database shows only
 * those of the hotel asked for.
 */
@Injectable()
export class DocumentsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly stays: StaysService,
    private readonly activity: ActivityService,
    knowledge: GuestKnowledge,
  ) {
    knowledge.answerWith((hotelId, question) => this.find(hotelId, question, true));
  }

  private run<T>(hotelId: string, work: (tx: Executor) => Promise<T>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', 'hostaria_assistant', true),
        set_config('assistant.hotel_id', ${hotelId}, true)`);
      return work(tx);
    });
  }

  private all(hotelId: string, guestsOnly = false) {
    return this.run(hotelId, (tx) =>
      tx
        .select()
        .from(documents)
        .where(and(eq(documents.hotelId, hotelId), guestsOnly ? forGuests : undefined))
        .orderBy(asc(documents.title)),
    );
  }

  async list(actor: Actor, hotelId: string) {
    const { hotel } = await this.stays.access(actor, hotelId);
    return { name: hotel.name, documents: await this.all(hotelId) };
  }

  /** What answers a question best. The titles help to ask again when nothing is found. */
  async search(actor: Actor, hotelId: string, question: string) {
    await this.stays.access(actor, hotelId);
    return this.find(hotelId, question, false);
  }

  private async find(hotelId: string, question: string, guestsOnly: boolean) {
    const words = anyWordOf(question);
    const asked = sql`(to_tsquery('spanish', ${words}) || to_tsquery('english', ${words}))`;
    const found = words
      ? await this.run(hotelId, (tx) =>
          tx
            .select({ title: chunks.title, text: chunks.content })
            .from(chunks)
            .innerJoin(documents, eq(documents.id, chunks.documentId))
            .where(
              and(
                eq(chunks.hotelId, hotelId),
                guestsOnly ? forGuests : undefined,
                sql`${chunks.search} @@ ${asked}`,
              ),
            )
            .orderBy(sql`ts_rank(${chunks.search}, ${asked}) desc`, asc(chunks.position))
            .limit(FOUND),
        )
      : [];
    const titles = (await this.all(hotelId, guestsOnly)).map((each) => each.title);
    return { found, titles };
  }

  /** Writes it whole, with its pieces; a new one without an `id`. */
  async save(actor: Actor, hotelId: string, input: DocumentInput, id?: string) {
    const hotel = await this.stays.assertCanManage(actor, hotelId);
    return this.run(hotelId, async (tx) => {
      const values = { ...input, hotelId, updatedAt: new Date() };
      if (!id) {
        const count = await tx.$count(documents, eq(documents.hotelId, hotelId));
        if (count >= MAX_DOCUMENTS) {
          throw new HttpException(
            { code: "tooMany", message: `A hotel can have ${MAX_DOCUMENTS} documents.` },
            HttpStatus.CONFLICT,
          );
        }
      }
      const [saved] = id
        ? await tx
            .update(documents)
            .set(values)
            .where(and(eq(documents.id, id), eq(documents.hotelId, hotelId)))
            .returning({ id: documents.id })
        : await tx.insert(documents).values(values).returning({ id: documents.id });
      if (!saved) throw notFound();
      await tx.delete(chunks).where(eq(chunks.documentId, saved.id));
      await tx.insert(chunks).values(
        chunksOf(input.content).map((content, position) => ({
          documentId: saved.id,
          hotelId,
          position,
          title: input.title,
          content,
        })),
      );
      await this.log(tx, actor, "document.saved", hotelId, hotel.name, input.title);
      return saved;
    });
  }

  async remove(actor: Actor, hotelId: string, id: string) {
    const hotel = await this.stays.assertCanManage(actor, hotelId);
    await this.run(hotelId, async (tx) => {
      const [removed] = await tx
        .delete(documents)
        .where(and(eq(documents.id, id), eq(documents.hotelId, hotelId)))
        .returning({ title: documents.title });
      if (!removed) throw notFound();
      await this.log(tx, actor, "document.removed", hotelId, hotel.name, removed.title);
    });
  }

  private async log(
    tx: Executor,
    actor: Actor,
    action: string,
    hotelId: string,
    hotel: string,
    item: string,
  ) {
    // The log is another module's: its own role does not reach it.
    await tx.execute(sql`select set_config('role', 'none', true)`);
    await this.activity.record(tx, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      clientName: actor.clientName,
      action,
      detail: { hotelId, hotel, item },
    });
  }
}
