import { fileURLToPath, pathToFileURL } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { databaseTarget, runCli } from "../config/cli.js";
import { loadEnv } from "../config/env.js";
import { createDatabase, createPool } from "./client.js";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

export const runMigrations = async (connectionString: string) => {
  const pool = createPool(connectionString);
  try {
    await migrate(createDatabase(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await runCli(async () => {
    const { DATABASE_URL } = loadEnv();
    console.log(`Migrando ${databaseTarget(DATABASE_URL).label}`);
    await runMigrations(DATABASE_URL);
    console.log("Migraciones aplicadas.");
  });
}
