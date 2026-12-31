import { Inject, Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";

/** Whose rows a piece of work may touch: one hotel, the hotels of a person, or every one. */
export type Scope = { hotelId: string } | { userId: string } | { all: true };

/**
 * The only way this module reaches the database. Its tables are read and written inside `run`,
 * where the database itself hides other hotels: a query that forgets its filter cannot leak them.
 */
@Injectable()
export class HotelsDb {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** For a change that also writes outside this module. Hotel tables still go through `run`. */
  transaction<T>(work: (tx: Executor) => Promise<T>) {
    return this.db.transaction(work);
  }

  run<T>(scope: Scope, work: (tx: Executor) => Promise<T>, executor: Executor = this.db) {
    const hotelId = "hotelId" in scope ? scope.hotelId : "";
    const userId = "userId" in scope ? scope.userId : "";
    const all = "all" in scope ? "on" : "";
    return executor.transaction(async (tx) => {
      // Local to the transaction: nothing stays on the pooled connection.
      await tx.execute(sql`select set_config('hotels.hotel_id', ${hotelId}, true),
        set_config('hotels.user_id', ${userId}, true), set_config('hotels.all', ${all}, true)`);
      await tx.execute(sql`set local role hostaria_hotels`);
      const result = await work(tx);
      // `executor` may be a longer transaction that goes on to write elsewhere.
      await tx.execute(sql`reset role`);
      return result;
    });
  }
}
