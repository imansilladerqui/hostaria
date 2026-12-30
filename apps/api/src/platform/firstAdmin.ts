import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { hashPassword } from "../auth/password.js";
import { CliError } from "../config/cli.js";
import type { Database } from "../db/client.js";
import { platformAdmins, users } from "../db/schema.js";

/** Más que a un usuario de hotel (12): esta cuenta puede entrar en todos los hoteles. */
export const ADMIN_PASSWORD_MIN_LENGTH = 14;
/** El tope del login: una contraseña más larga no dejaría entrar. */
const PASSWORD_MAX_LENGTH = 200;

const emailSchema = z.email().transform((value) => value.toLowerCase());
const nameSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);

export const parseAdmin = (input: { email: string; name: string }) => {
  const email = emailSchema.safeParse(input.email.trim());
  if (!email.success) throw new CliError("El email no es válido");
  const name = nameSchema.safeParse(input.name);
  if (!name.success) throw new CliError("El nombre necesita entre 2 y 120 caracteres");
  return { email: email.data, name: name.data };
};

export const assertStrongPassword = (password: string, email: string) => {
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new CliError(
      `La contraseña necesita entre ${ADMIN_PASSWORD_MIN_LENGTH} y ${PASSWORD_MAX_LENGTH} caracteres`,
    );
  }
  const lower = password.toLowerCase();
  const user = email.split("@")[0]?.toLowerCase() ?? "";
  if (
    new Set(lower).size < 6 ||
    lower.includes("hostar") ||
    (user.length >= 4 && lower.includes(user))
  ) {
    throw new CliError("Contraseña demasiado previsible: sin tu email, «hostar» ni repeticiones");
  }
};

/**
 * El primer admin de la plataforma. Solo si no hay ninguno, y siempre como cuenta nueva: nunca
 * da permisos a una cuenta de hotel que ya existe.
 */
export const createFirstAdmin = async (
  db: Database,
  input: { email: string; name: string; password: string },
) => {
  const { email, name } = parseAdmin(input);
  assertStrongPassword(input.password, email);
  const passwordHash = await hashPassword(input.password);
  const [firstName = name, ...rest] = name.split(/\s+/);

  await db.transaction(async (tx) => {
    // Dos ejecuciones a la vez no pueden crear dos: la segunda espera y ya ve al primero.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hostaria:first-admin'))`);
    const [admin] = await tx.select({ id: platformAdmins.userId }).from(platformAdmins).limit(1);
    if (admin) throw new CliError("Ya hay un admin: este comando solo crea el primero");
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (taken) throw new CliError("Ya hay una cuenta con ese email: usa otro");
    const [user] = await tx
      .insert(users)
      .values({ email, name, firstName, lastName: rest.join(" "), passwordHash })
      .returning({ id: users.id });
    if (!user) throw new Error("No se pudo crear la cuenta");
    await tx.insert(platformAdmins).values({ userId: user.id });
  });
  return email;
};
