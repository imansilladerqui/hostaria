import { createHash, randomBytes } from "node:crypto";

/** 32 bytes aleatorios: imposible de adivinar. Es lo que viaja en la cookie. */
export const generateSessionToken = () => randomBytes(32).toString("base64url");

/**
 * En la base de datos guardamos el SHA-256 del token, no el token. Aquí basta un hash rápido
 * (no argon2) porque el token ya es aleatorio y largo: no hay diccionario que probar.
 */
export const hashSessionToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const SESSION_COOKIE = "hostaria_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
