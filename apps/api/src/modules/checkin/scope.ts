import { Inject, Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";

export type Scope = { hotelId: string } | { all: true };

/**
 * The only way this module reaches the database: inside `run`, as a role the database itself
 * keeps to one hotel.
 */
@Injectable()
export class CheckinDb {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** For a change that also writes outside this module. Its own tables still go through `run`. */
  transaction<T>(work: (tx: Executor) => Promise<T>) {
    return this.db.transaction(work);
  }

  run<T>(scope: Scope, work: (tx: Executor) => Promise<T>, executor: Executor = this.db) {
    const hotelId = "hotelId" in scope ? scope.hotelId : "";
    const all = "all" in scope ? "on" : "";
    return executor.transaction(async (tx) => {
      // A longer transaction goes on afterwards as who it was.
      const before = await tx.execute<{ role: string }>(
        sql`select current_setting('role') as role`,
      );
      // Local to the transaction: nothing stays on the pooled connection.
      await tx.execute(sql`select set_config('role', 'hostaria_checkin', true),
        set_config('checkin.hotel_id', ${hotelId}, true),
        set_config('checkin.all', ${all}, true)`);
      const result = await work(tx);
      // Not needed after an error: rolling back undoes the settings too.
      await tx.execute(sql`select set_config('role', ${before.rows[0]?.role ?? "none"}, true)`);
      return result;
    });
  }
}
