import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { apiError } from "../common/apiError.js";
import { AuthService } from "./auth.service.js";
import { IS_PUBLIC, WITHOUT_HOTEL_KEY } from "./decorators.js";
import { SESSION_COOKIE } from "./sessionToken.js";

/**
 * Guard global: corre antes de cada ruta. Privado por defecto: olvidarse de proteger una
 * ruta nueva no la deja abierta; para abrirla hay que marcarla con @Public() a propósito.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    if (typeof token !== "string" || token.length === 0) {
      throw new UnauthorizedException(apiError("loginRequired", "Inicia sesión para continuar"));
    }

    const session = await this.auth.validate(token);
    if (!session) {
      throw new UnauthorizedException(apiError("sessionExpired", "La sesión ha caducado"));
    }
    // Sin hotel (admin de la plataforma), solo las rutas que lo admiten a propósito.
    const withoutHotel = this.reflector.getAllAndOverride<boolean>(WITHOUT_HOTEL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!session.hotel && !withoutHotel) {
      throw new ForbiddenException(apiError("noHotel", "Esta cuenta no trabaja en ningún hotel"));
    }
    request.session = session;
    return true;
  }
}
