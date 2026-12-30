import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

export type Database = NodePgDatabase<typeof schema>;

/** Token de inyección: los servicios piden `@Inject(DB)` y Nest les da la misma conexión. */
export const DB = Symbol("DB");
export const DB_POOL = Symbol("DB_POOL");
/** La conexión sin hotel, para abrir transacciones «como un hotel» (ver hotelScope.ts). */
export const DB_ROOT = Symbol("DB_ROOT");

export const createPool = (connectionString: string) => new pg.Pool({ connectionString, max: 10 });

export const createDatabase = (pool: pg.Pool): Database =>
  drizzle({ client: pool, schema, casing: "snake_case" });
