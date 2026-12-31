import type { Request, Response } from "express";
import type { Env } from "../../../kernel/config/env.js";
import { SESSION_COOKIE } from "../../../kernel/http/access.js";
import { type AccountsService, SESSION_TTL_MS } from "../accounts.service.js";
import { CHALLENGE_TTL_MS } from "../secondFactor/factors.service.js";

/** Holds a second-factor step in progress. On its own it opens nothing. */
export const CHALLENGE_COOKIE = "hostaria_challenge";

export const cookieOptions = (env: Env) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.PUBLIC_URL.startsWith("https:"),
  path: "/",
});

export const challengeCookieOptions = (env: Env) => ({
  ...cookieOptions(env),
  maxAge: CHALLENGE_TTL_MS,
});

export const cookies = (request: Request) =>
  (request.cookies ?? {}) as Record<string, string | undefined>;

export const openSession = async (
  accounts: AccountsService,
  env: Env,
  userId: string,
  request: Request,
  response: Response,
) => {
  const token = await accounts.startSession(userId, request.headers["user-agent"] ?? "");
  response.cookie(SESSION_COOKIE, token, { ...cookieOptions(env), maxAge: SESSION_TTL_MS });
};
