import { parseArgs } from "node:util";
import { ask, CliError, confirmTarget, runCli } from "../config/cli.js";
import { loadEnv } from "../config/env.js";
import { createDatabase, createPool } from "../db/client.js";
import { assertStrongPassword, createFirstAdmin, parseAdmin } from "./firstAdmin.js";

/**
 * Crea el primer admin de la plataforma, a mano y en el servidor (o contra su base). La
 * contraseña solo se teclea: no va en argumentos, variables de entorno ni archivos.
 *
 *   pnpm build && pnpm --filter @hostaria/api create-admin --email tu@correo.es --name "Ana García"
 */
await runCli(async () => {
  let values: { email?: string; name?: string };
  try {
    ({ values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" } } }));
  } catch {
    throw new CliError('Uso: create-admin --email tu@correo.es --name "Ana García"');
  }
  const admin = parseAdmin({ email: values.email ?? "", name: values.name ?? "" });

  const env = loadEnv();
  await confirmTarget(env.DATABASE_URL);
  const password = await ask("Contraseña: ", { hidden: true });
  assertStrongPassword(password, admin.email);
  if ((await ask("Repítela: ", { hidden: true })) !== password) {
    throw new CliError("Las contraseñas no coinciden");
  }

  const pool = createPool(env.DATABASE_URL);
  try {
    const email = await createFirstAdmin(createDatabase(pool), { ...admin, password });
    console.log(`Admin creado: ${email}`);
  } finally {
    await pool.end();
  }
});
