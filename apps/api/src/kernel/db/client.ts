import { Logger } from "@nestjs/common";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";

const logger = new Logger("Database");

export type Database = NodePgDatabase;
/** The database or an open transaction: lets a use case group changes from several domains. */
export type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * A connection that dies (Postgres restarting, the network dropping) reports it as an event, and an
 * event nobody listens to ends the process. Listened to here, the pool opens a new one when needed.
 */
export const createPool = (connectionString: string) => {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
  const report = (error: Error) => logger.warn(`Database connection lost: ${error.message}`);
  // The pool hears its idle connections; one that is in use has to be heard by itself.
  pool.on("error", report);
  pool.on("connect", (client) => client.on("error", report));
  return pool;
};

export const createDatabase = (pool: pg.Pool): Database =>
  drizzle({ client: pool, casing: "snake_case" });
