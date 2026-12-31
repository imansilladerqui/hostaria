import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";

export type Database = NodePgDatabase;
/** The database or an open transaction: lets a use case group changes from several domains. */
export type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export const createPool = (connectionString: string) =>
  new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });

export const createDatabase = (pool: pg.Pool): Database =>
  drizzle({ client: pool, casing: "snake_case" });
