import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Lo que comparten los comandos que se lanzan a mano contra la base. */

/** Un fallo cuyo texto se puede enseñar: no lleva secretos ni datos de la consulta. */
export class CliError extends Error {}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const SAFE_SSL_MODES = new Set(["require", "verify-ca", "verify-full"]);
/** Parámetros con los que el driver cambiaría de servidor o dejaría de comprobar el certificado. */
const FORBIDDEN_PARAMS = ["host", "hostaddr", "ssl", "uselibpqcompat"];

/**
 * A qué base se va a escribir, sin usuario ni contraseña. Fuera de esta máquina exige TLS con
 * certificado comprobado: por ahí viajan contraseñas cifradas y datos de huéspedes.
 */
export const databaseTarget = (connectionString: string) => {
  const url = new URL(connectionString);
  if (FORBIDDEN_PARAMS.some((name) => url.searchParams.has(name))) {
    throw new CliError(`DATABASE_URL no admite estos parámetros: ${FORBIDDEN_PARAMS.join(", ")}`);
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  const modes = url.searchParams.getAll("sslmode");
  if (!local && !(modes.length === 1 && SAFE_SSL_MODES.has(modes[0] ?? ""))) {
    throw new CliError("La base no está en esta máquina: DATABASE_URL necesita sslmode=require");
  }
  return { local, label: `${url.hostname}:${url.port || "5432"}${url.pathname}` };
};

/** Una pregunta por terminal. Con `hidden`, lo tecleado no se ve ni queda en el historial. */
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
      if (!answered) reject(new CliError("Cancelado"));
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
 * Solo a mano y sabiendo dónde: sin terminal (CI, tubería, cron) no se ejecuta, y hay que
 * escribir la base que se va a tocar.
 */
export const confirmTarget = async (connectionString: string) => {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new CliError("Este comando solo se ejecuta a mano, desde una terminal");
  }
  const { local, label } = databaseTarget(connectionString);
  console.log(`Base de datos ${local ? "de esta máquina" : "REMOTA"}: ${label}`);
  if ((await ask("Escríbela para continuar: ")).trim() !== label) {
    throw new CliError("No coincide: no se ha cambiado nada");
  }
};

/**
 * Ejecuta un comando. De un error inesperado solo sale su código: el mensaje del driver puede
 * llevar la dirección de la base o los valores de la consulta (emails, hashes).
 */
export const runCli = async (command: () => Promise<void>) => {
  try {
    await command();
  } catch (error) {
    if (error instanceof CliError) console.error(error.message);
    else {
      const { code, cause } = error as { code?: string; cause?: { code?: string } };
      console.error(`El comando ha fallado (código ${cause?.code ?? code ?? "desconocido"})`);
    }
    process.exitCode = 1;
  }
};
