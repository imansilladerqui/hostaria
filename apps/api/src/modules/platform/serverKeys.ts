import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { exportJWK, generateKeyPair, type JWK } from "jose";
import type { Database } from "../../kernel/db/client.js";
import { serverKeys } from "./schema.js";

/**
 * The token signing key and the cookie key. Created on first boot.
 * Before production the private key must move from the database to a secrets manager.
 */
const loadOrCreate = async <T extends Record<string, unknown>>(
  db: Database,
  name: string,
  create: () => Promise<T>,
) => {
  const read = async () => {
    const [row] = await db.select().from(serverKeys).where(eq(serverKeys.name, name));
    return row?.value as T | undefined;
  };
  const existing = await read();
  if (existing) return existing;
  await db
    .insert(serverKeys)
    .values({ name, value: await create() })
    .onConflictDoNothing();
  const saved = await read();
  if (!saved) throw new Error(`Could not create the key ${name}`);
  return saved;
};

export const loadServerKeys = async (db: Database) => {
  const signing = await loadOrCreate(db, "signing", async () => {
    const { privateKey } = await generateKeyPair("RS256", { extractable: true });
    const jwk: JWK = await exportJWK(privateKey);
    return { ...jwk, kid: randomBytes(8).toString("hex"), alg: "RS256", use: "sig" };
  });
  const cookies = await loadOrCreate(db, "cookies", async () => ({
    key: randomBytes(32).toString("base64url"),
  }));
  return { signing: signing as JWK, cookieKey: String(cookies.key) };
};
