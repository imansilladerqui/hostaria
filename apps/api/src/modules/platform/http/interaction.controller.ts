import { Controller, Get, HttpCode, Param, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { Access, CurrentActor } from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { CLI_CLIENT_ID, OAuthService } from "../oauth.service.js";

/** The "Do you let this application sign in as you?" screen. */
@Controller("api/interaction")
export class InteractionController {
  constructor(private readonly oauth: OAuthService) {}

  /** Where the OAuth server sends the browser; forwards to the screen. */
  @Access("public")
  @Get(":uid")
  open(@Param("uid") uid: string, @Res() response: Response) {
    response.redirect(303, `/connect/${encodeURIComponent(uid)}`);
  }

  private details(request: Request, response: Response) {
    return this.oauth.provider.interactionDetails(request, response);
  }

  @Access("public")
  @Get(":uid/details")
  async show(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const { params } = await this.details(request, response);
    const redirect = new URL(String(params.redirect_uri));
    return {
      clientName: await this.oauth.clientName(String(params.client_id)),
      redirectHost: redirect.host,
      // Only our own terminal: any other application chose its name itself.
      verified: String(params.client_id) === CLI_CLIENT_ID,
      usesAi: String(params.resource ?? "").endsWith("/mcp") || !params.resource,
    };
  }

  @Post(":uid/approve")
  @HttpCode(200)
  async approve(
    @CurrentActor() actor: Actor,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { params } = await this.details(request, response);
    const grant = new this.oauth.provider.Grant({
      accountId: actor.user.id,
      clientId: String(params.client_id),
    });
    const resource = String(params.resource ?? `${this.oauth.provider.issuer}/mcp`);
    grant.addResourceScope(resource, "hostaria");
    grant.addOIDCScope("openid offline_access hostaria");
    const grantId = await grant.save();
    const redirectTo = await this.oauth.provider.interactionResult(
      request,
      response,
      { login: { accountId: actor.user.id, remember: false }, consent: { grantId } },
      { mergeWithLastSubmission: false },
    );
    return { redirectTo };
  }

  @Access("public")
  @Post(":uid/deny")
  @HttpCode(200)
  async deny(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const redirectTo = await this.oauth.provider.interactionResult(
      request,
      response,
      { error: "access_denied", error_description: "The user did not allow it" },
      { mergeWithLastSubmission: false },
    );
    return { redirectTo };
  }
}
