import { Body, Controller, HttpCode, HttpException, HttpStatus, Post, Req } from "@nestjs/common";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { Request } from "express";
import { z } from "zod";
import { Access, CurrentActor } from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { ZodPipe } from "../../../kernel/http/zodPipe.js";
import { PasswordsService } from "../passwords.service.js";
import { FactorsService } from "../secondFactor/factors.service.js";
import { emailSchema, PASSWORD_MAX_LENGTH } from "../user.js";
import { CHALLENGE_COOKIE, cookies } from "./cookies.js";
import { proofSchema } from "./secondFactor.controller.js";

const password = z.string().min(1).max(PASSWORD_MAX_LENGTH);
const changeSchema = proofSchema.extend({ newPassword: password });
const forgotSchema = z.object({ email: emailSchema });
const resetSchema = z.object({ token: z.string().min(1).max(200), password });

@Controller("api/password")
export class PasswordController {
  constructor(
    private readonly passwords: PasswordsService,
    private readonly factors: FactorsService,
  ) {}

  /** Browser only, and always proven again: the current password, or the passkey. */
  @Post()
  @HttpCode(204)
  async change(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(changeSchema)) body: z.infer<typeof changeSchema>,
    @Req() request: Request,
  ) {
    if (!body.password && !body.assertion) {
      throw new HttpException(
        { code: "passwordNeeded", message: "Enter your current password" },
        HttpStatus.FORBIDDEN,
      );
    }
    await this.factors.confirm(
      actor,
      {
        password: body.password,
        assertion: body.assertion as unknown as AuthenticationResponseJSON | undefined,
      },
      cookies(request)[CHALLENGE_COOKIE],
      request.ip ?? "unknown",
    );
    await this.passwords.change(actor, body.newPassword);
  }

  @Access("public")
  @Post("forgot")
  @HttpCode(204)
  forgot(
    @Body(new ZodPipe(forgotSchema)) body: z.infer<typeof forgotSchema>,
    @Req() request: Request,
  ) {
    this.passwords.requestReset(body.email, request.ip ?? "unknown");
  }

  @Access("public")
  @Post("reset")
  @HttpCode(204)
  async reset(@Body(new ZodPipe(resetSchema)) body: z.infer<typeof resetSchema>) {
    await this.passwords.reset(body.token, body.password);
  }
}
