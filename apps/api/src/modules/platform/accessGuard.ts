import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { Env } from "../../kernel/config/env.js";
import { ENV } from "../../kernel/db/tokens.js";
import {
  ACCESS,
  type AccessKind,
  BEFORE_SECOND_FACTOR,
  bearerToken,
  SESSION_COOKIE,
  unauthorized,
} from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { AccountsService } from "./accounts.service.js";
import { OAuthService, resources } from "./oauth.service.js";
import { SecondFactorRule } from "./secondFactor/rule.js";

/** Everything is closed unless marked: forgetting the decorator leaves a route web-only. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accounts: AccountsService,
    private readonly oauth: OAuthService,
    private readonly secondFactor: SecondFactorRule,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { actor?: Actor }>();
    const kind =
      this.reflector.getAllAndOverride<AccessKind>(ACCESS, [
        context.getHandler(),
        context.getClass(),
      ]) ?? "web";

    const token = bearerToken(request);
    if (token) {
      if (kind === "public") return true;
      if (kind !== "webOrCli") throw unauthorized();
      const access = await this.oauth.verifyAccessToken(token, resources(this.env.PUBLIC_URL).api);
      if (!access) throw unauthorized();
      request.actor = { ...access, channel: "cli" };
      await this.assertSecondFactor(context, access.user.id);
      return true;
    }

    // A change from a browser is only accepted from our own web app (CSRF). Public routes allow a
    // missing Origin: AI assistants are not browsers.
    const { origin } = request.headers;
    const changes = !["GET", "HEAD", "OPTIONS"].includes(request.method);
    const foreign = origin !== this.env.PUBLIC_URL && (origin !== undefined || kind !== "public");
    if (changes && foreign) {
      throw new HttpException(
        { code: "badOrigin", message: "Request not allowed" },
        HttpStatus.FORBIDDEN,
      );
    }
    if (kind === "public") return true;
    const cookie = (request.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const session = cookie ? await this.accounts.userFromSession(cookie) : undefined;
    if (!session) throw unauthorized();
    const { sessionId, ...user } = session;
    request.actor = { user, channel: "ui", sessionId };
    await this.assertSecondFactor(context, user.id);
    return true;
  }

  private async assertSecondFactor(context: ExecutionContext, userId: string) {
    const allowed = this.reflector.getAllAndOverride<boolean>(BEFORE_SECOND_FACTOR, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!allowed) await this.secondFactor.assertMet(userId);
  }
}
