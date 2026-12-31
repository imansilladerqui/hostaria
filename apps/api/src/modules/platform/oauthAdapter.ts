import { and, eq, or, sql } from "drizzle-orm";
import type { Adapter, AdapterPayload } from "oidc-provider";
import type { Database } from "../../kernel/db/client.js";
import { oauthRecords as records } from "./schema.js";

/** Stores in Postgres what the OAuth server needs to remember. Expired records are not returned. */
export const createOAuthAdapter =
  (db: Database) =>
  (model: string): Adapter => {
    const byId = (id: string) => and(eq(records.model, model), eq(records.id, id));

    const read = async (where: ReturnType<typeof and>) => {
      const [row] = await db.select().from(records).where(where);
      if (!row || (row.expiresAt && row.expiresAt < new Date())) return undefined;
      return row.payload as AdapterPayload;
    };

    return {
      async upsert(id, payload, expiresIn) {
        const values = {
          model,
          id,
          payload: payload as Record<string, unknown>,
          grantId: payload.grantId ?? null,
          uid: payload.uid ?? null,
          userCode: payload.userCode ?? null,
          expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null,
        };
        await db
          .insert(records)
          .values(values)
          .onConflictDoUpdate({ target: [records.model, records.id], set: values });
      },
      find: (id) => read(byId(id)),
      findByUid: (uid) => read(and(eq(records.model, model), eq(records.uid, uid))),
      findByUserCode: (code) => read(and(eq(records.model, model), eq(records.userCode, code))),
      async consume(id) {
        const consumed = JSON.stringify(Math.floor(Date.now() / 1000));
        await db
          .update(records)
          .set({ payload: sql`jsonb_set(${records.payload}, '{consumed}', ${consumed}::jsonb)` })
          .where(byId(id));
      },
      async destroy(id) {
        await db.delete(records).where(byId(id));
      },
      async revokeByGrantId(grantId) {
        await db
          .delete(records)
          .where(
            or(
              eq(records.grantId, grantId),
              and(eq(records.model, "Grant"), eq(records.id, grantId)),
            ),
          );
      },
    };
  };
