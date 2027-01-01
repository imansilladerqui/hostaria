import { randomBytes } from "node:crypto";
import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { Executor } from "../../kernel/db/client.js";
import { hashToken } from "./invitations.service.js";
import { apiKeys } from "./schema.js";
import { CheckinDb } from "./scope.js";

const MAX_KEYS = 5;

/** The keys of hotels' own servers. Each opens its hotel and nothing else. */
@Injectable()
export class KeysService {
  constructor(private readonly db: CheckinDb) {}

  list(hotelId: string) {
    return this.db.run({ hotelId }, (tx) =>
      tx
        .select({
          id: apiKeys.id,
          name: apiKeys.name,
          createdAt: apiKeys.createdAt,
          lastUsedAt: apiKeys.lastUsedAt,
        })
        .from(apiKeys)
        .where(eq(apiKeys.hotelId, hotelId))
        .orderBy(asc(apiKeys.createdAt)),
    );
  }

  /** The key is told once: afterwards it cannot be read back. */
  async create(hotelId: string, name: string, executor: Executor) {
    if ((await this.list(hotelId)).length >= MAX_KEYS) {
      throw new HttpException(
        { code: "tooManyKeys", message: `A hotel can have ${MAX_KEYS} keys. Remove one first.` },
        HttpStatus.CONFLICT,
      );
    }
    const key = `hk_${randomBytes(32).toString("base64url")}`;
    await this.db.run(
      { hotelId },
      (tx) => tx.insert(apiKeys).values({ hotelId, name, keyHash: hashToken(key) }),
      executor,
    );
    return key;
  }

  /** The removed key's name, if there was one. */
  async remove(hotelId: string, id: string, executor: Executor) {
    const [removed] = await this.db.run(
      { hotelId },
      (tx) =>
        tx
          .delete(apiKeys)
          .where(and(eq(apiKeys.hotelId, hotelId), eq(apiKeys.id, id)))
          .returning({ name: apiKeys.name }),
      executor,
    );
    return removed?.name;
  }

  /** Which hotel a key is of, noting that it was used. */
  async hotelOf(key: string) {
    const [found] = await this.db.run({ all: true }, (tx) =>
      tx
        .update(apiKeys)
        .set({ lastUsedAt: new Date() })
        .where(eq(apiKeys.keyHash, hashToken(key)))
        .returning({ hotelId: apiKeys.hotelId }),
    );
    return found?.hotelId;
  }
}
