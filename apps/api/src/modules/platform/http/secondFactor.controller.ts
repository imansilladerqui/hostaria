import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import { z } from "zod";
import type { Env } from "../../../kernel/config/env.js";
import { ENV } from "../../../kernel/db/tokens.js";
import { Access, BeforeSecondFactor, CurrentActor } from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { ZodPipe } from "../../../kernel/http/zodPipe.js";
import { AccountsService } from "../accounts.service.js";
import { FactorsService } from "../secondFactor/factors.service.js";
import { SecondFactorRule } from "../secondFactor/rule.js";
import { PASSWORD_MAX_LENGTH } from "../user.js";
import {
  CHALLENGE_COOKIE,
  challengeCookieOptions,
  cookieOptions,
  cookies,
  openSession,
} from "./cookies.js";

/** Only the shape: the passkey library checks the contents and the signature. */
const credentialSchema = z.looseObject({
  id: z.string().min(1).max(2000),
  rawId: z.string().max(2000),
  type: z.literal("public-key"),
  response: z.looseObject({ clientDataJSON: z.string() }),
});
const assertionSchema = z.object({ response: credentialSchema });
const password = z.string().min(1).max(PASSWORD_MAX_LENGTH);
/** How a person proves it is still them: the password, or their passkey. */
export const proofSchema = z.object({
  password: password.optional(),
  assertion: credentialSchema.optional(),
});
type Proof = z.infer<typeof proofSchema>;
const passkeySchema = z.object({
  response: credentialSchema,
  label: z.string().trim().min(1).max(60).default("Passkey"),
});
@Controller("api")
export class SecondFactorController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly factors: FactorsService,
    private readonly rule: SecondFactorRule,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The sign-in waiting for its second step. */
  private async signInChallenge(request: Request) {
    const challenge = await this.factors.find(cookies(request)[CHALLENGE_COOKIE]);
    if (challenge.purpose !== "signIn") {
      throw new HttpException(
        { code: "challengeExpired", message: "That step has expired. Start again." },
        HttpStatus.UNAUTHORIZED,
      );
    }
    return challenge;
  }

  private async finishSignIn(userId: string, request: Request, response: Response) {
    response.clearCookie(CHALLENGE_COOKIE, cookieOptions(this.env));
    await openSession(this.accounts, this.env, userId, request, response);
  }

  @Access("public")
  @Post("session/passkey/options")
  @HttpCode(200)
  async signInOptions(@Req() request: Request) {
    return this.factors.passkeySignInOptions(await this.signInChallenge(request));
  }

  @Access("public")
  @Post("session/passkey")
  @HttpCode(204)
  async signInWithPasskey(
    @Body(new ZodPipe(assertionSchema)) body: z.infer<typeof assertionSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challenge = await this.signInChallenge(request);
    await this.factors.passkeySignIn(
      challenge,
      body.response as unknown as AuthenticationResponseJSON,
    );
    await this.finishSignIn(this.factors.owner(challenge), request, response);
  }

  @Access("public")
  @Post("session/passwordless/options")
  @HttpCode(200)
  async passwordlessOptions(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, options } = await this.factors.passwordlessStart(request.ip ?? "unknown");
    response.cookie(CHALLENGE_COOKIE, token, challengeCookieOptions(this.env));
    return options;
  }

  @Access("public")
  @Post("session/passwordless")
  @HttpCode(204)
  async passwordless(
    @Body(new ZodPipe(assertionSchema)) body: z.infer<typeof assertionSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challenge = await this.factors.find(cookies(request)[CHALLENGE_COOKIE]);
    const userId = await this.factors.passwordlessSignIn(
      challenge,
      body.response as unknown as AuthenticationResponseJSON,
    );
    await this.finishSignIn(userId, request, response);
  }

  // Managing factors is for a person in the browser: terminal and AI tokens are rejected.

  @BeforeSecondFactor()
  @Get("factors")
  async list(@CurrentActor() actor: Actor) {
    return {
      factors: await this.factors.list(actor.user.id),
      recentSignIn: await this.accounts.signedInRecently(actor.sessionId),
    };
  }

  @BeforeSecondFactor()
  @Post("factors/confirm/options")
  @HttpCode(200)
  async confirmOptions(
    @CurrentActor() actor: Actor,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, options } = await this.factors.confirmationStart(actor);
    response.cookie(CHALLENGE_COOKIE, token, challengeCookieOptions(this.env));
    return options;
  }

  /** Changing one's own factors needs no proof just after signing in. */
  private async confirmChange(actor: Actor, proof: Proof, request: Request) {
    const empty = !proof.password && !proof.assertion;
    if (empty && (await this.accounts.signedInRecently(actor.sessionId))) return;
    await this.factors.confirm(
      actor,
      {
        password: proof.password,
        assertion: proof.assertion as unknown as AuthenticationResponseJSON | undefined,
      },
      cookies(request)[CHALLENGE_COOKIE],
      request.ip ?? "unknown",
    );
  }

  @Post("factors/disable")
  @HttpCode(204)
  async disable(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(proofSchema)) body: Proof,
    @Req() request: Request,
  ) {
    await this.rule.assertMayKeep(actor.user.id, 0);
    await this.confirmChange(actor, body, request);
    await this.factors.removeAll(actor);
  }

  /** Checks who is asking and opens the step in which one factor can be added. */
  private async startEnrolment(actor: Actor, proof: Proof, request: Request, response: Response) {
    await this.confirmChange(actor, proof, request);
    const token = await this.factors.open({
      userId: actor.user.id,
      purpose: "enrol",
      sessionId: actor.sessionId,
    });
    response.cookie(CHALLENGE_COOKIE, token, challengeCookieOptions(this.env));
    return this.factors.find(token);
  }

  @BeforeSecondFactor()
  @Post("factors/passkey/options")
  @HttpCode(200)
  async enrolOptions(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(proofSchema)) body: Proof,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challenge = await this.startEnrolment(actor, body, request, response);
    return this.factors.passkeyEnrolOptions(actor.user, challenge);
  }

  @BeforeSecondFactor()
  @Post("factors/passkey")
  @HttpCode(204)
  async enrolPasskey(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(passkeySchema)) body: z.infer<typeof passkeySchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challenge = await this.factors.find(cookies(request)[CHALLENGE_COOKIE]);
    this.factors.assertEnrolment(challenge, actor);
    await this.factors.passkeyEnrol(
      actor,
      challenge,
      body.response as unknown as RegistrationResponseJSON,
      body.label,
    );
    response.clearCookie(CHALLENGE_COOKIE, cookieOptions(this.env));
  }

  @Post("factors/:id/remove")
  @HttpCode(204)
  async remove(
    @CurrentActor() actor: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(proofSchema)) body: Proof,
    @Req() request: Request,
  ) {
    const others = (await this.factors.list(actor.user.id)).filter((each) => each.id !== id);
    await this.rule.assertMayKeep(actor.user.id, others.length);
    await this.confirmChange(actor, body, request);
    if (!(await this.factors.remove(actor, id))) {
      throw new HttpException({ code: "notFound", message: "Not found" }, HttpStatus.NOT_FOUND);
    }
  }
}
