import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { Request } from "express";
import { z } from "zod";
import { Access, CurrentActor } from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { ZodPipe } from "../../../kernel/http/zodPipe.js";
import { ActivityService } from "../../activity/index.js";
import { AdminsService } from "../admins.service.js";
import { FactorsService } from "../secondFactor/factors.service.js";
import { emailSchema, nameSchema, PASSWORD_MAX_LENGTH } from "../user.js";
import { CHALLENGE_COOKIE, cookies } from "./cookies.js";
import { proofSchema } from "./secondFactor.controller.js";

const password = z.string().min(1).max(PASSWORD_MAX_LENGTH);
const inviteSchema = proofSchema.extend({ email: emailSchema, name: nameSchema });
const acceptSchema = z.object({ token: z.string().min(1).max(200), password });
const sendSchema = z.object({ token: z.string().min(1).max(200) });
const logSchema = z.object({ before: z.iso.datetime().optional() });

/** Browser only, and administrators only: terminal and AI tokens are rejected. */
@Controller("api")
export class AdminController {
  constructor(
    private readonly admins: AdminsService,
    private readonly factors: FactorsService,
    private readonly activity: ActivityService,
  ) {}

  @Get("activity/all")
  async log(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(logSchema)) query: z.infer<typeof logSchema>,
  ) {
    await this.admins.assertAdmin(actor.user.id);
    return this.activity.all(query.before ? new Date(query.before) : undefined);
  }

  @Get("admins")
  async list(@CurrentActor() actor: Actor) {
    await this.admins.assertAdmin(actor.user.id);
    return this.admins.list();
  }

  @Post("admins")
  @HttpCode(201)
  async invite(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(inviteSchema)) body: z.infer<typeof inviteSchema>,
    @Req() request: Request,
  ) {
    await this.admins.assertAdmin(actor.user.id);
    // Always asked, however recent the sign-in: it creates someone who can do everything.
    const proof = {
      password: body.password,
      assertion: body.assertion as unknown as AuthenticationResponseJSON | undefined,
    };
    await this.factors.confirm(actor, proof, cookies(request)[CHALLENGE_COOKIE], request.ip ?? "");
    return this.admins.invite(actor, { email: body.email, name: body.name });
  }

  @Post("invitations/send")
  @HttpCode(200)
  async send(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(sendSchema)) body: z.infer<typeof sendSchema>,
  ) {
    await this.admins.assertAdmin(actor.user.id);
    return this.admins.sendInvitation(actor, body.token);
  }

  @Post("admins/:id/remove")
  @HttpCode(204)
  async remove(
    @CurrentActor() actor: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(proofSchema)) body: z.infer<typeof proofSchema>,
    @Req() request: Request,
  ) {
    await this.admins.assertAdmin(actor.user.id);
    // Always asked, like inviting.
    const proof = {
      password: body.password,
      assertion: body.assertion as unknown as AuthenticationResponseJSON | undefined,
    };
    await this.factors.confirm(actor, proof, cookies(request)[CHALLENGE_COOKIE], request.ip ?? "");
    await this.admins.remove(actor, id);
  }

  /** Goes to the invited address only, and the link is not shown: nothing to prove again. */
  @Post("admins/:id/invitation/resend")
  @HttpCode(200)
  async resend(@CurrentActor() actor: Actor, @Param("id", ParseUUIDPipe) id: string) {
    await this.admins.assertAdmin(actor.user.id);
    return this.admins.resendInvitation(actor, id);
  }

  @Delete("admins/:id/invitation")
  @HttpCode(204)
  async cancel(@CurrentActor() actor: Actor, @Param("id", ParseUUIDPipe) id: string) {
    await this.admins.assertAdmin(actor.user.id);
    await this.admins.cancel(actor, id);
  }

  @Access("public")
  @Post("invitations/accept")
  @HttpCode(204)
  async accept(@Body(new ZodPipe(acceptSchema)) body: z.infer<typeof acceptSchema>) {
    await this.admins.accept(body.token, body.password);
  }
}
