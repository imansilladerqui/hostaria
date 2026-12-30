import {
  type ImportRoomTypesInput,
  type Invitation,
  importRoomTypesSchema,
  invitationTokenSchema,
  type JoinInput,
  joinSchema,
  type Onboarding,
  type SignupInput,
  signupSchema,
} from "@hostaria/shared";
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { setSessionCookie } from "../auth/auth.controller.js";
import { AuthService } from "../auth/auth.service.js";
import { CurrentSession, Public, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { InvitationsService } from "./invitations.service.js";
import { OnboardingService } from "./onboarding.service.js";

const checkSchema = z.object({ token: invitationTokenSchema });

/**
 * El alta por invitación. Públicas: quien llega aún no tiene sesión.
 * El token viaja en el CUERPO de un POST, nunca en la URL: las URL acaban en los registros de
 * los servidores y proxies, y quien leyera esos registros podría canjear el enlace.
 */
@Controller("signup")
export class SignupController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** ¿Vale este enlace? Para pintar el formulario: email, cargo, si ya tiene cuenta. */
  @Public()
  @Post("check")
  @HttpCode(200)
  check(@Body(new ZodValidationPipe(checkSchema)) body: { token: string }): Promise<Invitation> {
    return this.invitations.peek(body.token);
  }

  /** Canjea el enlace y deja la sesión abierta: del alta se pasa directo a la Bienvenida. */
  @Public()
  @Post()
  @HttpCode(204)
  async signup(
    @Body(new ZodValidationPipe(signupSchema)) body: SignupInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const { userId, hotelId } = await this.invitations.accept(body, request.ip ?? "desconocida");
    const { token, expiresAt } = await this.auth.openSession(userId, hotelId);
    setSessionCookie(response, this.env, token, expiresAt);
  }

  /** Canjea un enlace de equipo: la cuenta y el acceso al hotel que invita, y la sesión abierta. */
  @Public()
  @Post("join")
  @HttpCode(204)
  async join(
    @Body(new ZodValidationPipe(joinSchema)) body: JoinInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const { userId, hotelId } = await this.invitations.join(body, request.ip ?? "desconocida");
    const { token, expiresAt } = await this.auth.openSession(userId, hotelId);
    setSessionCookie(response, this.env, token, expiresAt);
  }
}

/** El asistente de Bienvenida. Solo dirección: configura el hotel entero. */
@Support("config")
@Controller("onboarding")
@Roles("owner")
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get()
  status(@CurrentSession() session: SessionContext): Promise<Onboarding> {
    return this.onboarding.status(session.hotel.id);
  }

  @Post("room-types")
  @HttpCode(201)
  roomTypesFromImport(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(importRoomTypesSchema)) body: ImportRoomTypesInput,
  ): Promise<Onboarding> {
    return this.onboarding.roomTypesFromImport(session.hotel.id, body);
  }

  @Post("complete")
  @HttpCode(200)
  complete(@CurrentSession() session: SessionContext): Promise<Onboarding> {
    return this.onboarding.complete(session.hotel.id);
  }
}
