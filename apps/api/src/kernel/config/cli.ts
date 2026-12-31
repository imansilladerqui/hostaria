import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Shared by the commands that are run by hand against the database. */

/** An error whose message is safe to show: no secrets or query data. */
export class CliError extends Error {}

// `db` is the docker-compose database: a name that only exists inside its private network.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "db"]);
const SAFE_SSL_MODES = new Set(["require", "verify-ca", "verify-full"]);
/** Parameters that would make the driver switch server or skip the certificate check. */
const FORBIDDEN_PARAMS = ["host", "hostaddr", "ssl", "uselibpqcompat"];

/**
 * Which database will be written to, without user or password. Outside this machine it requires
 * TLS with a verified certificate: password hashes and personal data travel over it.
 */
export const databaseTarget = (connectionString: string) => {
  const url = new URL(connectionString);
  if (FORBIDDEN_PARAMS.some((name) => url.searchParams.has(name))) {
    throw new CliError(
      `DATABASE_URL does not accept these parameters: ${FORBIDDEN_PARAMS.join(", ")}`,
    );
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  const modes = url.searchParams.getAll("sslmode");
  if (!local && !(modes.length === 1 && SAFE_SSL_MODES.has(modes[0] ?? ""))) {
    throw new CliError("The database is not on this machine: DATABASE_URL needs sslmode=require");
  }
  return { local, label: `${url.hostname}:${url.port || "5432"}${url.pathname}` };
};

/** Asks in the terminal. With `hidden`, the input is not echoed or kept in history. */
export const ask = (prompt: string, { hidden = false } = {}) =>
  new Promise<string>((resolve, reject) => {
    let muted = false;
    const output = new Writable({
      write(chunk, _encoding, done) {
        if (!muted) process.stdout.write(chunk);
        done();
      },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
    let answered = false;
    rl.on("close", () => {
      if (!answered) reject(new CliError("Cancelled"));
    });
    rl.question(prompt, (answer) => {
      answered = true;
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    muted = hidden;
  });

/**
 * By hand only and knowing where: without a terminal (CI, pipe, cron) it does not run, and the
 * target database has to be typed.
 */
export const confirmTarget = async (connectionString: string) => {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new CliError("This command only runs by hand, from a terminal");
  }
  const { local, label } = databaseTarget(connectionString);
  console.log(`${local ? "Local" : "REMOTE"} database: ${label}`);
  if ((await ask("Type it to continue: ")).trim() !== label) {
    throw new CliError("It does not match: nothing was changed");
  }
};

/**
 * Runs a command. For unexpected errors only the code is printed: the driver message may contain
 * the database address or query values (emails, hashes).
 */
export const runCli = async (command: () => Promise<void>) => {
  try {
    await command();
  } catch (error) {
    if (error instanceof CliError) console.error(error.message);
    else {
      const { code, cause } = error as { code?: string; cause?: { code?: string } };
      console.error(`The command failed (code ${cause?.code ?? code ?? "unknown"})`);
    }
    process.exitCode = 1;
  }
};
