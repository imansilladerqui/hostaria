import "reflect-metadata";
import { createHash, randomBytes } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { sql } from "drizzle-orm";
import { inject } from "vitest";
import { AppModule } from "../src/app.module.js";
import { setupApp } from "../src/app.setup.js";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import { createFirstAdmin } from "../src/modules/platform/firstAdmin.js";
import { SecondFactorRule } from "../src/modules/platform/secondFactor/rule.js";

const PORT = 4199;
export const URL_BASE = `http://127.0.0.1:${PORT}`;
export const ADMIN = {
  email: "jane@example.com",
  name: "Jane Doe",
  // Only exists in the throwaway test database.
  password: "purple-otter-lamp-violin-42",
};

export const startApp = async () => {
  process.env.DATABASE_URL = inject("databaseUrl");
  process.env.PUBLIC_URL = URL_BASE;
  // Tests never reach a real model.
  delete process.env.ANTHROPIC_API_KEY;
  const app = await NestFactory.create(AppModule, { bodyParser: false, logger: ["error"] });
  await setupApp(app);
  // Most tests are about something else; the rule has its own in secondFactor.test.ts.
  app.get(SecondFactorRule).enforced = false;
  await app.listen(PORT, "127.0.0.1");
  return app;
};

export const resetData = async (app: INestApplication) => {
  const db = app.get<Database>(DB);
  await db.execute(
    sql`truncate platform.users, platform.oauth_records, activity.proposals, activity.entries, hotels.hotels, checkin.settings, checkin.links, checkin.registrations, checkin.travellers, checkin.api_keys, assistant.conversations, assistant.usage, assistant.traces, assistant.documents, assistant.memories, assistant.budgets cascade`,
  );
  await createFirstAdmin(db, ADMIN);
};

/** The bare minimum of a browser: keeps cookies and does not follow redirects on its own. */
export class Browser {
  private readonly cookies = new Map<string, string>();

  async request(
    path: string,
    init: { method?: string; body?: unknown; origin?: string; accept?: string } = {},
  ) {
    const response = await fetch(new URL(path, URL_BASE), {
      method: init.method ?? "GET",
      redirect: "manual",
      headers: {
        origin: init.origin ?? URL_BASE,
        cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.accept ? { accept: init.accept } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at);
      const value = pair.slice(at + 1);
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }

  login(password = ADMIN.password, email = ADMIN.email) {
    return this.request("/api/session", { method: "POST", body: { email, password } });
  }
}

/** The full path of an application: register, ask for permission, approve and exchange. */
export const authorize = async (browser: Browser, resource: "mcp" | "api") => {
  const redirectUri = "http://127.0.0.1:53999/callback";
  const registration = await browser.request("/oauth/reg", {
    method: "POST",
    body: {
      client_name: "Test assistant",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      application_type: "native",
    },
  });
  const { client_id: clientId } = (await registration.json()) as { client_id: string };
  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: "hostaria",
    resource: `${URL_BASE}/${resource}`,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  const start = await browser.request(`/oauth/auth?${query}`);
  const interaction = start.headers.get("location") ?? "";
  const approval = await browser.request(`${interaction}/approve`, { method: "POST" });
  const { redirectTo } = (await approval.json()) as { redirectTo: string };
  const resumed = await browser.request(redirectTo);
  const code = new URL(resumed.headers.get("location") ?? "").searchParams.get("code") ?? "";

  const exchange = async (body: Record<string, string>) => {
    const response = await fetch(`${URL_BASE}/oauth/token`, {
      method: "POST",
      body: new URLSearchParams({
        client_id: clientId,
        resource: `${URL_BASE}/${resource}`,
        ...body,
      }),
    });
    return (await response.json()) as { access_token: string; refresh_token: string };
  };
  const tokens = await exchange({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  return {
    ...tokens,
    refresh: () => exchange({ grant_type: "refresh_token", refresh_token: tokens.refresh_token }),
  };
};
