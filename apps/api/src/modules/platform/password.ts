import { randomBytes } from "node:crypto";
import argon2 from "argon2";

/**
 * Argon2id is the recommended password algorithm: deliberately slow and memory-hungry, so trying
 * millions of stolen passwords is very expensive.
 */
export const hashPassword = (plain: string) => argon2.hash(plain, { type: argon2.argon2id });

export const verifyPassword = (hash: string, plain: string) => argon2.verify(hash, plain);

let dummyHash: Promise<string> | undefined;

/**
 * Hash of a password nobody knows. Unknown emails are verified against it, so the response takes
 * the same time and does not reveal which emails are registered.
 */
export const getDummyHash = () => {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex"));
  return dummyHash;
};
