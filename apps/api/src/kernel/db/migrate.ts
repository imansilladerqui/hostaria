import { fileURLToPath, pathToFileURL } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { databaseTarget, runCli } from "../config/cli.js";
import { createDatabase, createPool } from "./client.js";

/** Each module brings its own migrations. A module goes after the ones it uses. */
const MODULES = ["activity", "platform", "hotels", "checkin", "assistant", "imports"];

export const runMigrations = async (connectionString: string) => {
  databaseTarget(connectionString);
  const pool = createPool(connectionString);
  try {
    for (const name of MODULES) {
      // Resolved from the package root, so it works from src and from dist.
      const folder = new URL(`../../../src/modules/${name}/migrations`, import.meta.url);
      await migrate(createDatabase(pool), {
        migrationsFolder: fileURLToPath(folder),
        migrationsTable: `migrations_${name}`,
      });
    }
  } finally {
    await pool.end();
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await runCli(async () => runMigrations(process.env.DATABASE_URL ?? ""));
}
