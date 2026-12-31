import { parseArgs } from "node:util";
import { ask, CliError, confirmTarget, runCli } from "../../kernel/config/cli.js";
import { createDatabase, createPool } from "../../kernel/db/client.js";
import { assertStrongPassword, createFirstAdmin, parseAdmin } from "./firstAdmin.js";

/**
 * Creates the first administrator, by hand on the server. The password is only typed: it never goes
 * in arguments, environment variables or files.
 */
await runCli(async () => {
  const usage = 'Usage: create-admin --email you@example.com --name "Jane Doe"';
  let values: { email?: string; name?: string };
  try {
    ({ values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" } } }));
  } catch {
    throw new CliError(usage);
  }
  if (!values.email || !values.name) throw new CliError(usage);
  const admin = parseAdmin({ email: values.email, name: values.name });

  const url = process.env.DATABASE_URL ?? "";
  await confirmTarget(url);
  const password = await ask("Password (14 characters or more): ", { hidden: true });
  assertStrongPassword(password, admin.email);
  if ((await ask("Repeat it: ", { hidden: true })) !== password) {
    throw new CliError("The passwords do not match");
  }

  const pool = createPool(url);
  try {
    const email = await createFirstAdmin(createDatabase(pool), { ...admin, password });
    console.log(`Admin created: ${email}`);
  } finally {
    await pool.end();
  }
});
