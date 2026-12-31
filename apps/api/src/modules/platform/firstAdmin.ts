import { eq, sql } from "drizzle-orm";
import { CliError } from "../../kernel/config/cli.js";
import type { Database } from "../../kernel/db/client.js";
import { hashPassword } from "./password.js";
import { platformAdmins, users } from "./schema.js";
import { emailSchema, nameSchema, PASSWORD_MAX_LENGTH } from "./user.js";

export const ADMIN_PASSWORD_MIN_LENGTH = 14;

export const parseAdmin = (input: { email: string; name: string }) => {
  const email = emailSchema.safeParse(input.email.trim());
  if (!email.success) throw new CliError("The email is not valid");
  const name = nameSchema.safeParse(input.name);
  if (!name.success) throw new CliError("The name needs 2 to 120 characters");
  return { email: email.data, name: name.data };
};

export const assertStrongPassword = (password: string, email: string) => {
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new CliError(
      `The password needs ${ADMIN_PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters`,
    );
  }
  const lower = password.toLowerCase();
  const user = email.split("@")[0]?.toLowerCase() ?? "";
  if (
    new Set(lower).size < 6 ||
    lower.includes("hostar") ||
    (user.length >= 4 && lower.includes(user))
  ) {
    throw new CliError("Password too predictable: avoid your email, 'hostar' and repetitions");
  }
};

/** The first admin. Only if there is none, and always as a new account. */
export const createFirstAdmin = async (
  db: Database,
  input: { email: string; name: string; password: string },
) => {
  const { email, name } = parseAdmin(input);
  assertStrongPassword(input.password, email);
  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    // Two concurrent runs cannot create two: the second one waits and sees the first.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hostaria:first-admin'))`);
    const [admin] = await tx.select({ id: platformAdmins.userId }).from(platformAdmins).limit(1);
    if (admin)
      throw new CliError("There is already an admin: this command only creates the first one");
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (taken) throw new CliError("There is already an account with that email: use another one");
    const [user] = await tx
      .insert(users)
      .values({ email, name, passwordHash })
      .returning({ id: users.id });
    if (!user) throw new Error("Could not create the account");
    await tx.insert(platformAdmins).values({ userId: user.id });
  });
  return email;
};
