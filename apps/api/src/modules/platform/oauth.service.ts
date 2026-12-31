import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { and, desc, eq, sql } from "drizzle-orm";
import { importJWK, jwtVerify } from "jose";
import Provider, { errors, interactionPolicy } from "oidc-provider";
import type { Env } from "../../kernel/config/env.js";
import type { Database } from "../../kernel/db/client.js";
import { DB, ENV } from "../../kernel/db/tokens.js";
import { AccountsService } from "./accounts.service.js";
import { createOAuthAdapter } from "./oauthAdapter.js";
import { oauthRecords as records } from "./schema.js";
import { loadServerKeys } from "./serverKeys.js";

export const CLI_CLIENT_ID = "hostaria-cli";
const SCOPE = "hostaria";
const ACCESS_TOKEN_TTL = 15 * 60;
const GRANT_TTL = 30 * 24 * 60 * 60;

/**
 * Each token opens ONE door. An AI assistant's token does not work on the API, so it cannot confirm
 * its own proposals; the terminal's token does not work on the MCP.
 */
export const resources = (publicUrl: string) => ({
  mcp: `${publicUrl}/mcp`,
  api: `${publicUrl}/api`,
});

@Injectable()
export class OAuthService implements OnModuleInit {
  provider!: Provider;
  private publicKey!: Awaited<ReturnType<typeof importJWK>>;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly accounts: AccountsService,
  ) {}

  async onModuleInit() {
    const { signing, cookieKey } = await loadServerKeys(this.db);
    const { d, p, q, dp, dq, qi, ...publicJwk } = signing;
    this.publicKey = await importJWK(publicJwk, "RS256");
    const allowed = Object.values(resources(this.env.PUBLIC_URL));

    // Every authorization goes through our screen: the web session decides who you are.
    const policy = interactionPolicy.base();
    policy
      .get("login")
      ?.checks.add(
        new interactionPolicy.Check(
          "web_session_required",
          "End-User authentication is required",
          "login_required",
          (ctx) => !ctx.oidc.result?.login,
        ),
      );

    this.provider = new Provider(this.env.PUBLIC_URL, {
      adapter: createOAuthAdapter(this.db),
      clients: [
        {
          client_id: CLI_CLIENT_ID,
          client_name: "hostaria terminal",
          application_type: "native",
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          redirect_uris: ["http://127.0.0.1/callback"],
        },
      ],
      clientDefaults: {
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      jwks: { keys: [signing as never] },
      cookies: { keys: [cookieKey] },
      scopes: ["openid", "offline_access", SCOPE],
      pkce: { required: () => true },
      routes: {
        authorization: "/oauth/auth",
        token: "/oauth/token",
        registration: "/oauth/reg",
        revocation: "/oauth/revoke",
        jwks: "/oauth/jwks",
        userinfo: "/oauth/userinfo",
        end_session: "/oauth/logout",
      },
      interactions: { policy, url: (_ctx, interaction) => `/api/interaction/${interaction.uid}` },
      findAccount: async (_ctx, id) =>
        (await this.accounts.findUser(id))
          ? { accountId: id, claims: async () => ({ sub: id }) }
          : undefined,
      features: {
        devInteractions: { enabled: false },
        registration: { enabled: true },
        revocation: { enabled: true },
        userinfo: { enabled: false },
        resourceIndicators: {
          enabled: true,
          defaultResource: () => resources(this.env.PUBLIC_URL).mcp,
          useGrantedResource: () => true,
          getResourceServerInfo: (_ctx, resource) => {
            if (!allowed.includes(resource)) throw new errors.InvalidTarget();
            return {
              scope: SCOPE,
              audience: resource,
              accessTokenTTL: ACCESS_TOKEN_TTL,
              accessTokenFormat: "jwt",
              jwt: { sign: { alg: "RS256" } },
            };
          },
        },
      },
      extraTokenClaims: (_ctx, token) =>
        "grantId" in token && token.grantId ? { grant_id: token.grantId } : undefined,
      issueRefreshToken: async (_ctx, client) => client.grantTypeAllowed("refresh_token"),
      expiresWithSession: async () => false,
      rotateRefreshToken: true,
      ttl: {
        AccessToken: ACCESS_TOKEN_TTL,
        AuthorizationCode: 60,
        Grant: GRANT_TTL,
        RefreshToken: GRANT_TTL,
        Interaction: 10 * 60,
        Session: 60 * 60,
      },
      renderError: (ctx, out) => {
        ctx.type = "text/plain";
        ctx.body = `Authorization could not be completed: ${out.error}`;
      },
    });
    // The API sits behind the web app: headers carry the public address (see app.setup.ts).
    this.provider.proxy = true;
  }

  /** Checks signature, issuer, audience and that the grant still exists (revoking cuts access at once). */
  async verifyAccessToken(token: string, audience: string) {
    try {
      const { payload } = await jwtVerify(token, this.publicKey, {
        issuer: this.env.PUBLIC_URL,
        audience,
        algorithms: ["RS256"],
        typ: "at+jwt",
      });
      const grantId = String(payload.grant_id ?? "");
      const grant = await this.findGrant(grantId);
      if (!grant || grant.accountId !== payload.sub) return undefined;
      const user = await this.accounts.findUser(grant.accountId);
      if (!user) return undefined;
      return { user, grantId, clientName: await this.clientName(grant.clientId) };
    } catch {
      return undefined;
    }
  }

  private async findGrant(grantId: string) {
    const [row] = await this.db
      .select()
      .from(records)
      .where(and(eq(records.model, "Grant"), eq(records.id, grantId)));
    if (!row || (row.expiresAt && row.expiresAt < new Date())) return undefined;
    return row.payload as { accountId: string; clientId: string; iat?: number };
  }

  async clientName(clientId: string) {
    const client = await this.provider.Client.find(clientId);
    return client?.clientName ?? "Unnamed application";
  }

  async listGrants(userId: string) {
    const rows = await this.db
      .select()
      .from(records)
      .where(and(eq(records.model, "Grant"), sql`${records.payload}->>'accountId' = ${userId}`))
      .orderBy(desc(records.expiresAt));
    return Promise.all(
      rows.map(async (row) => {
        const payload = row.payload as { clientId: string; iat: number };
        return {
          id: row.id,
          clientName: await this.clientName(payload.clientId),
          createdAt: new Date(payload.iat * 1000),
        };
      }),
    );
  }

  /** Deletes the grant and all its codes and tokens. */
  async revokeGrant(userId: string, grantId: string) {
    const grant = await this.findGrant(grantId);
    if (grant?.accountId !== userId) return false;
    await createOAuthAdapter(this.db)("Grant").revokeByGrantId(grantId);
    return true;
  }
}
