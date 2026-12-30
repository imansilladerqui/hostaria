import { Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { LoginThrottle } from "./loginThrottle.js";
import { RolesGuard } from "./roles.guard.js";
import { SessionGuard } from "./session.guard.js";
import { SupportPrivacyInterceptor } from "./supportPrivacy.interceptor.js";

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    // Un contador por instancia de la app (y por test): estado aislado, sin variables globales.
    { provide: LoginThrottle, useFactory: () => new LoginThrottle() },
    // El orden importa: primero saber quién eres (sesión), después qué puedes hacer (rol).
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Modo soporte: los datos personales de los huéspedes no salen.
    { provide: APP_INTERCEPTOR, useClass: SupportPrivacyInterceptor },
  ],
  exports: [AuthService, LoginThrottle],
})
export class AuthModule {}
