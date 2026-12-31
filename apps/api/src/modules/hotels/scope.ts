import { Inject, Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";

/** Whose rows a piece of work may touch: one hotel, the hotels of a person, or every one. */
export type Scope = { hotelId: string } | { userId: string } | { all: true };

type Settings = Record<"role" | "hotelId" | "userId" | "all", string | null>;

/** Local to the transaction: nothing stays on the pooled connection. */
const apply = (tx: Executor, { role, hotelId, userId, all }: Settings) =>
  tx.execute(sql`select set_config('role', ${role}, true),
    set_config('hotels.hotel_id', ${hotelId ?? ""}, true),
    set_config('hotels.user_id', ${userId ?? ""}, true),
    set_config('hotels.all', ${all ?? ""}, true)`);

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
      // A longer transaction goes on afterwards: it gets back the role and the scope it had.
      const before = await tx.execute<Settings>(sql`select current_setting('role') as role,
        current_setting('hotels.hotel_id', true) as "hotelId",
        current_setting('hotels.user_id', true) as "userId",
        current_setting('hotels.all', true) as "all"`);
      await apply(tx, { role: "hostaria_hotels", hotelId, userId, all });
      const result = await work(tx);
      // Not needed after an error: rolling back undoes the settings too.
      await apply(tx, before.rows[0] as Settings);
      return result;
    });
  }
}
