import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import type { Env } from "../../../kernel/config/env.js";
import type { Database } from "../../../kernel/db/client.js";
import { DB, ENV } from "../../../kernel/db/tokens.js";
import {
  Access,
  BeforeSecondFactor,
  CurrentActor,
  SESSION_COOKIE,
} from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { ZodPipe } from "../../../kernel/http/zodPipe.js";
import { ActivityService } from "../../activity/index.js";
import { AccountsService } from "../accounts.service.js";
import { AdminsService } from "../admins.service.js";
import { AvatarsService } from "../avatars.service.js";
import { NameChange } from "../nameChange.js";
import { OAuthService } from "../oauth.service.js";
import { FactorsService } from "../secondFactor/factors.service.js";
import { SecondFactorRule } from "../secondFactor/rule.js";
import { emailSchema, nameSchema, PASSWORD_MAX_LENGTH } from "../user.js";
import {
  CHALLENGE_COOKIE,
  challengeCookieOptions,
  cookieOptions,
  openSession,
  rememberLook,
} from "./cookies.js";

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
const renameSchema = z.object({ name: nameSchema });
const lookSchema = z
  .strictObject({ language: z.enum(["en", "es"]), theme: z.enum(["light", "dark"]) })
  .partial()
  .refine((look) => Object.keys(look).length > 0);

const notFound = () =>
  new HttpException({ code: "notFound", message: "Not found" }, HttpStatus.NOT_FOUND);

@Controller("api")
export class AccountController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly oauth: OAuthService,
    private readonly nameChange: NameChange,
    private readonly factors: FactorsService,
    private readonly secondFactor: SecondFactorRule,
    private readonly admins: AdminsService,
    private readonly avatars: AvatarsService,
    private readonly activity: ActivityService,
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private logRevoked(actor: Actor, kind: "app" | "session") {
    return this.activity.record(this.db, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      action: "access.revoked",
      detail: { kind },
    });
  }

  @Access("public")
  @Post("session")
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(loginSchema)) body: z.infer<typeof loginSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const user = await this.accounts.login({ ...body, ip: request.ip ?? "unknown" });
    const secondFactor = await this.factors.kindsOf(user.id);
    if (secondFactor.length === 0) {
      await openSession(this.accounts, this.env, user.id, request, response);
      return user;
    }
    // The password is only half: no session until a factor is proven.
    const token = await this.factors.open({ userId: user.id, purpose: "signIn" });
    response.cookie(CHALLENGE_COOKIE, token, challengeCookieOptions(this.env));
    return { secondFactor };
  }

  @BeforeSecondFactor()
  @Delete("session")
  @HttpCode(204)
  async logout(@CurrentActor() actor: Actor, @Res({ passthrough: true }) response: Response) {
    if (actor.sessionId) await this.accounts.endSession(actor.user.id, actor.sessionId);
    response.clearCookie(SESSION_COOKIE, cookieOptions(this.env));
  }

  @Access("webOrCli")
  @BeforeSecondFactor()
  @Get("me")
  async me(@CurrentActor() actor: Actor, @Res({ passthrough: true }) response: Response) {
    const look = await this.accounts.lookOf(actor.user.id);
    // Changed on another device: this browser follows from its next page.
    rememberLook(this.env, response, look);
    return {
      ...look,
      ...actor.user,
      isAdmin: await this.admins.isAdmin(actor.user.id),
      avatarUrl: await this.avatars.urlOf(actor.user.id),
      secondFactorMissing: await this.secondFactor.missing(actor.user.id),
    };
  }

  @Access("webOrCli")
  @Patch("me/name")
  async rename(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(renameSchema)) body: z.infer<typeof renameSchema>,
  ) {
    await this.nameChange.now(actor, body.name);
    return { ...actor.user, name: body.name };
  }

  /** Anyone's own, whatever their role: there is no way to name another account. */
  @Access("web")
  @Patch("me/look")
  @HttpCode(204)
  async chooseLook(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(lookSchema)) body: z.infer<typeof lookSchema>,
  ) {
    await this.accounts.chooseLook(actor.user.id, body);
  }

  /** Live access: browsers with a session and authorized apps (terminal, AI). */
  @Access("webOrCli")
  @Get("connections")
  async connections(@CurrentActor() actor: Actor) {
    const [sessions, apps] = await Promise.all([
      this.accounts.listSessions(actor.user.id),
      this.oauth.listGrants(actor.user.id),
    ]);
    return {
      sessions: sessions.map((session) => ({
        ...session,
        current: session.id === actor.sessionId,
      })),
      apps: apps.map((app) => ({ ...app, current: app.id === actor.grantId })),
    };
  }

  @Access("webOrCli")
  @Delete("connections/apps/:id")
  @HttpCode(204)
  async revokeApp(@CurrentActor() actor: Actor, @Param("id") id: string) {
    if (!(await this.oauth.revokeGrant(actor.user.id, id))) throw notFound();
    await this.logRevoked(actor, "app");
  }

  @Access("webOrCli")
  @Delete("connections/sessions/:id")
  @HttpCode(204)
  async endSession(@CurrentActor() actor: Actor, @Param("id", ParseUUIDPipe) id: string) {
    if (!(await this.accounts.endSession(actor.user.id, id))) throw notFound();
    await this.logRevoked(actor, "session");
  }
}
