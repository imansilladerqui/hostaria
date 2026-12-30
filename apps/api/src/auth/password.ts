import { randomBytes } from "node:crypto";
import argon2 from "argon2";

/**
 * Argon2id es el algoritmo recomendado hoy para contraseñas: es lento a propósito y usa
 * mucha memoria, así que probar millones de contraseñas robadas sale carísimo.
 */
export const hashPassword = (plain: string) => argon2.hash(plain, { type: argon2.argon2id });

export const verifyPassword = (hash: string, plain: string) => argon2.verify(hash, plain);

let dummyHash: Promise<string> | undefined;

/**
 * Hash de una contraseña que nadie conoce. Si el email no existe, verificamos contra este
 * hash igualmente: así la respuesta tarda lo mismo y no revela qué emails están registrados.
 */
export const getDummyHash = () => {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex"));
  return dummyHash;
};
