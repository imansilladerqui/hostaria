import {
  type LoginInput,
  loginSchema,
  type Me,
  type UpdateMeInput,
  type UserLocale,
  updateMeSchema,
} from "@hostaria/shared";
import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { PlatformSettingsService } from "../platform/platformSettings.service.js";
import { AuthService } from "./auth.service.js";
import { CurrentSession, Public, WithoutHotel } from "./decorators.js";
import type { AnySession } from "./sessionContext.js";
import { SESSION_COOKIE } from "./sessionToken.js";

/**
 * Copia del idioma del usuario en una cookie que el panel lee al pintar en el servidor:
 * así la primera página ya sale en su idioma sin esperar a /auth/me. La verdad está en la
 * base (users.locale); la cookie solo es una caché. No es httpOnly: no es un secreto.
 */
const LOCALE_COOKIE = "hostaria_locale";
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** La cookie de sesión. La pone el login y también el alta de un hotel nuevo. */
export const setSessionCookie = (response: Response, env: Env, token: string, expiresAt: Date) => {
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript del navegador no puede leerla: un XSS no roba la sesión.
    secure: env.COOKIE_SECURE, // En producción, solo viaja por HTTPS.
    sameSite: "lax", // Otro sitio no puede mandar peticiones POST con tu sesión (CSRF).
    expires: expiresAt,
    path: "/",
  });
};

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly settings: PlatformSettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(204)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    // Detrás de un proxy, `request.ip` es la del cliente solo si Express confía en él
    // (trust proxy, al desplegar): si no, todos compartirían la IP del proxy.
    const { token, expiresAt, locale } = await this.auth.login(body, request.ip ?? "desconocida");
    setSessionCookie(response, this.env, token, expiresAt);
    // Al entrar desde otro navegador, el idioma elegido te sigue.
    if (locale) this.setLocaleCookie(response, locale);
  }

  @Post("logout")
  @WithoutHotel()
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    if (typeof token === "string") await this.auth.logout(token);
    response.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  @Get("me")
  @WithoutHotel()
  me(@CurrentSession() session: AnySession): Promise<Me> {
    return this.toMe(session);
  }

  /** El usuario cambia lo suyo: el idioma, o su nombre y apellidos. No toca datos del hotel. */
  @Patch("me")
  @WithoutHotel()
  async updateMe(
    @CurrentSession() session: AnySession,
    @Body(new ZodValidationPipe(updateMeSchema)) body: UpdateMeInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Me> {
    if ("locale" in body) {
      await this.auth.updateLocale(session.user.id, body.locale);
      this.setLocaleCookie(response, body.locale);
      return this.toMe({ ...session, user: { ...session.user, locale: body.locale } });
    }
    const name = await this.auth.updateName(session.user.id, body.firstName, body.lastName);
    return this.toMe({
      ...session,
      user: { ...session.user, firstName: body.firstName, lastName: body.lastName, name },
    });
  }

  /** Con el aviso de la plataforma: lo pinta el panel arriba, a todos los hoteles. */
  private async toMe(session: AnySession): Promise<Me> {
    const { announcement } = await this.settings.get();
    return {
      user: session.user,
      hotel: session.hotel,
      role: session.role,
      platformAdmin: session.platformAdmin,
      support: session.support,
      announcement: announcement || null,
    };
  }

  private setLocaleCookie(response: Response, locale: UserLocale) {
    response.cookie(LOCALE_COOKIE, locale, {
      secure: this.env.COOKIE_SECURE,
      sameSite: "lax",
      maxAge: YEAR_MS,
      path: "/",
    });
  }
}
