import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import { records } from "./schema.js";

type Settings = Record<"role" | "hotelId" | "all", string | null>;

const apply = (tx: Executor, { role, hotelId, all }: Settings) =>
  tx.execute(sql`select set_config('role', ${role}, true),
    set_config('imports.hotel_id', ${hotelId ?? ""}, true),
    set_config('imports.all', ${all ?? ""}, true)`);

/** The only way to this module's table: the database itself hides other hotels. */
@Injectable()
export class ImportsDb {
  constructor(@Inject(DB) private readonly db: Database) {}

  list(hotelId: string) {
    return this.run(hotelId, (tx) =>
      tx
        .select({
          id: records.id,
          fileName: records.fileName,
          kind: records.kind,
          actorName: records.actorName,
          added: records.added,
          createdAt: records.createdAt,
        })
        .from(records)
        .where(eq(records.hotelId, hotelId))
        .orderBy(desc(records.createdAt)),
    );
  }

  async one(hotelId: string, id: string) {
    const [found] = await this.run(hotelId, (tx) =>
      tx
        .select()
        .from(records)
        .where(and(eq(records.id, id), eq(records.hotelId, hotelId))),
    );
    return found;
  }

  keep(record: typeof records.$inferInsert, executor: Executor) {
    return this.run(record.hotelId, (tx) => tx.insert(records).values(record), executor);
  }

  /** Empties the old files. That something was imported, and when, stays. */
  forget(before: Date) {
    return this.run(null, (tx) =>
      tx.update(records).set({ content: null, added: {} }).where(lt(records.createdAt, before)),
    );
  }

  /** Without a hotel, every one: only for the purge. */
  private run<T>(
    hotelId: string | null,
    work: (tx: Executor) => Promise<T>,
    executor: Executor = this.db,
  ) {
    return executor.transaction(async (tx) => {
      const before = await tx.execute<Settings>(sql`select current_setting('role') as role,
        current_setting('imports.hotel_id', true) as "hotelId",
        current_setting('imports.all', true) as "all"`);
      const all = hotelId ? "" : "on";
      await apply(tx, { role: "hostaria_imports", hotelId, all });
      const result = await work(tx);
      await apply(tx, before.rows[0] as Settings);
      return result;
    });
  }
}
