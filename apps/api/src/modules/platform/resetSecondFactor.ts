import { parseArgs } from "node:util";
import { CliError, confirmTarget, runCli } from "../../kernel/config/cli.js";
import { createDatabase, createPool } from "../../kernel/db/client.js";
import { removeSecondFactors } from "./secondFactor/reset.js";

/** For a lost phone or laptop, run by hand on the server: the account goes back to password only. */
await runCli(async () => {
  const usage = "Usage: reset-second-factor --email you@example.com";
  let values: { email?: string };
  try {
    ({ values } = parseArgs({ options: { email: { type: "string" } } }));
  } catch {
    throw new CliError(usage);
  }
  if (!values.email) throw new CliError(usage);

  const url = process.env.DATABASE_URL ?? "";
  await confirmTarget(url);
  const pool = createPool(url);
  try {
    const removed = await removeSecondFactors(createDatabase(pool), values.email);
    console.log(`Removed ${removed} second factor(s) and signed that user out everywhere`);
  } finally {
    await pool.end();
  }
});
