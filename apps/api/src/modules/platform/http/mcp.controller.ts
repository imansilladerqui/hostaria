import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Controller, Get, Inject, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import type { Env } from "../../../kernel/config/env.js";
import { ENV } from "../../../kernel/db/tokens.js";
import { Access, bearerToken } from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { McpRegistry } from "../../../kernel/mcp/registry.js";
import { OAuthService, resources } from "../oauth.service.js";
import { SecondFactorRule } from "../secondFactor/rule.js";

/**
 * The administration MCP. Every request carries a person's token: tools do what that person can do,
 * and changes stay proposed until they confirm them on screen.
 */
@Controller()
export class McpController {
  constructor(
    private readonly oauth: OAuthService,
    private readonly registry: McpRegistry,
    private readonly secondFactor: SecondFactorRule,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private server(actor: Actor) {
    const server = new McpServer(
      { name: "hostaria", version: "0.1.0" },
      {
        instructions:
          "hostaria administration as the user who authorized the connection. Changes are not applied on their own: the user confirms them on screen.",
      },
    );
    this.registry.apply(server, actor);
    return server;
  }

  @Access("public")
  @Post("mcp")
  async handle(@Req() request: Request, @Res() response: Response) {
    // A foreign website cannot talk to this server from someone's browser.
    const origin = request.headers.origin;
    if (origin && origin !== this.env.PUBLIC_URL) {
      response.status(403).json({ error: "forbidden_origin" });
      return;
    }
    const token = bearerToken(request);
    const access = token
      ? await this.oauth.verifyAccessToken(token, resources(this.env.PUBLIC_URL).mcp)
      : undefined;
    if (!access) {
      // This is how the assistant discovers where to ask for permission.
      response
        .status(401)
        .set(
          "WWW-Authenticate",
          `Bearer resource_metadata="${this.env.PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"`,
        )
        .json({ error: "invalid_token" });
      return;
    }
    // An assistant is no way around it: it may have been authorized before.
    await this.secondFactor.assertMet(access.user.id);
    const server = this.server({ ...access, channel: "ai" });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    response.on("close", () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  }

  @Access("public")
  @Get("mcp")
  listen(@Res() response: Response) {
    response.status(405).set("Allow", "POST").end();
  }

  @Access("public")
  @Get([".well-known/oauth-protected-resource/mcp", ".well-known/oauth-protected-resource"])
  metadata() {
    return {
      resource: resources(this.env.PUBLIC_URL).mcp,
      authorization_servers: [this.env.PUBLIC_URL],
      scopes_supported: ["hostaria"],
      bearer_methods_supported: ["header"],
    };
  }
}
