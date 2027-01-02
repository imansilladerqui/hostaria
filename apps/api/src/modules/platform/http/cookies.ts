import type { Request, Response } from "express";
import type { Env } from "../../../kernel/config/env.js";
import { SESSION_COOKIE } from "../../../kernel/http/access.js";
import { type AccountsService, SESSION_TTL_MS } from "../accounts.service.js";
import { CHALLENGE_TTL_MS } from "../secondFactor/factors.service.js";

/** Holds a second-factor step in progress. On its own it opens nothing. */
const LOOK_TTL_MS = 365 * 24 * 60 * 60 * 1000;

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

/**
 * The screens are drawn on the server from these two cookies, so a choice saved in the account
 * reaches whatever browser its owner signs in from. The page writes them too: not `httpOnly`.
 */
export const rememberLook = (
  env: Env,
  response: Response,
  look: { language: string | null; theme: string | null },
) => {
  const options = { ...cookieOptions(env), httpOnly: false, maxAge: LOOK_TTL_MS };
  if (look.language) response.cookie("lang", look.language, options);
  if (look.theme) response.cookie("theme", look.theme, options);
};

export const openSession = async (
  accounts: AccountsService,
  env: Env,
  userId: string,
  request: Request,
  response: Response,
) => {
  const token = await accounts.startSession(userId, request.headers["user-agent"] ?? "");
  response.cookie(SESSION_COOKIE, token, { ...cookieOptions(env), maxAge: SESSION_TTL_MS });
  const look = await accounts.lookOf(userId);
  if (!look.language) {
    // What they are reading now, so that mail is written the same way.
    const asked = cookies(request).lang ?? request.headers["accept-language"] ?? "";
    look.language = asked.startsWith("es") ? "es" : "en";
    await accounts.chooseLook(userId, { language: look.language });
  }
  rememberLook(env, response, look);
};
