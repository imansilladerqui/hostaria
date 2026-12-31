import { type INestApplication, Logger } from "@nestjs/common";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import type Provider from "oidc-provider";
import type { Env } from "./kernel/config/env.js";
import { ENV } from "./kernel/db/tokens.js";
import { WindowCounter } from "./kernel/windowCounter.js";
import { OAuthService } from "./modules/platform/index.js";

const MAX_REGISTRATIONS_PER_HOUR = 30;
const MAX_REGISTRATIONS_TOTAL_PER_HOUR = 200;
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** An application may only receive the grant on this machine or over https. */
const safeRedirect = (value: unknown) => {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
  } catch {
    return false;
  }
};

/** An application chooses its own name: it may not pass for one of ours. */
const reservedName = (value: unknown) =>
  String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .includes("hostar");

/** Shared by startup and tests. The app is created with `bodyParser: false`. */
export const setupApp = async (app: INestApplication) => {
  const env = app.get<Env>(ENV);
  const publicUrl = new URL(env.PUBLIC_URL);
  const server = app.getHttpAdapter().getInstance() as express.Express;
  // One hop: the web app. The address is the last one in the header, added by what is in front of
  // the web app (the reverse proxy in production), not whatever a caller wrote before it.
  server.set("trust proxy", 1);

  app.use(helmet());
  // One line per request, without query strings or bodies.
  const requests = new Logger("Http");
  app.use((request: Request, response: Response, next: NextFunction) => {
    const started = Date.now();
    const path = request.path;
    response.on("finish", () => {
      if (path === "/api/health") return;
      requests.log(`${request.method} ${path} ${response.statusCode} ${Date.now() - started}ms`);
    });
    next();
  });
  app.use(cookieParser());
  // The public address is the configured one, not what the caller says.
  app.use((request: Request, _response: Response, next: NextFunction) => {
    request.headers.host = publicUrl.host;
    request.headers["x-forwarded-host"] = publicUrl.host;
    request.headers["x-forwarded-proto"] = publicUrl.protocol.slice(0, -1);
    next();
  });

  const registrations = new WindowCounter(60 * 60 * 1000);
  app.use(
    "/oauth/reg",
    express.json({ limit: "20kb" }),
    (request: Request, response: Response, next: NextFunction) => {
      if (request.method !== "POST") return next();
      const fromIp = registrations.increment(request.ip ?? "");
      // The global cap holds even if the client address is forged.
      const total = registrations.increment("all");
      if (fromIp > MAX_REGISTRATIONS_PER_HOUR || total > MAX_REGISTRATIONS_TOTAL_PER_HOUR) {
        response.status(429).json({ error: "temporarily_unavailable" });
        return;
      }
      const uris: unknown = request.body?.redirect_uris;
      if (!Array.isArray(uris) || !uris.every(safeRedirect)) {
        response.status(400).json({ error: "invalid_redirect_uri" });
        return;
      }
      if (reservedName(request.body?.client_name)) {
        response.status(400).json({ error: "invalid_client_metadata" });
        return;
      }
      next();
    },
  );

  // The OAuth server goes before the API routes. It exists once Nest has started.
  let oauth: ReturnType<Provider["callback"]> | undefined;
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.path === "/.well-known/oauth-authorization-server") {
      request.url = "/.well-known/openid-configuration";
    }
    const isOAuth =
      request.url.startsWith("/oauth/") || request.url === "/.well-known/openid-configuration";
    if (isOAuth && oauth) return void oauth(request, response);
    next();
  });
  app.use(express.json({ limit: "100kb" }));
  app.enableShutdownHooks();

  await app.init();
  oauth = app.get(OAuthService).provider.callback();
  return env;
};
