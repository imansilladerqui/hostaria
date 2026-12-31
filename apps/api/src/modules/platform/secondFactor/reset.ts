import { and, eq, ne, sql } from "drizzle-orm";
import { CliError } from "../../../kernel/config/cli.js";
import type { Database } from "../../../kernel/db/client.js";
import { challenges, factors, oauthRecords, sessions, users } from "../schema.js";

/**
 * Also ends every session and authorized app: whoever has the lost device, or whoever asked for the
 * reset in bad faith, keeps nothing open.
 */
export const removeSecondFactors = (db: Database, email: string) =>
  db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email.toLowerCase()));
    if (!user) throw new CliError("There is no user with that email");
    const removed = await tx
      .delete(factors)
      .where(eq(factors.userId, user.id))
      .returning({ id: factors.id });
    await tx
      .delete(challenges)
      .where(and(eq(challenges.userId, user.id), ne(challenges.purpose, "invite")));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    await tx.delete(oauthRecords).where(sql`${oauthRecords.payload}->>'accountId' = ${user.id}`);
    return removed.length;
  });
