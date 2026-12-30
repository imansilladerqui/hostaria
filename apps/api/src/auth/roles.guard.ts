import type { Role } from "@hostaria/shared";
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { apiError } from "../common/apiError.js";
import { PLATFORM_ADMIN_KEY, ROLES_KEY, SUPPORT_KEY, WITHOUT_HOTEL_KEY } from "./decorators.js";

/**
 * Corre después del SessionGuard. 401 = no sé quién eres; 403 = sé quién eres y no puedes.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const platformOnly = this.reflector.getAllAndOverride<boolean | undefined>(PLATFORM_ADMIN_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (platformOnly) {
      const { session } = context.switchToHttp().getRequest<Request>();
      // 404 y no 403: a quien no es del equipo, la consola ni le consta que exista.
      if (!session?.platformAdmin) throw new NotFoundException();
      return true;
    }

    this.checkSupport(context);

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!allowed || allowed.length === 0) return true;

    const { session } = context.switchToHttp().getRequest<Request>();
    if (!session?.role || !allowed.includes(session.role)) {
      throw new ForbiddenException(apiError("roleForbidden", "Tu rol no permite esta acción"));
    }
    return true;
  }

  /**
   * Modo soporte: el admin ve el hotel como dirección, pero solo para mirar y configurar.
   * Lo suyo (consola, «quién soy», salir) sigue abierto; el resto, según la marca @Support.
   */
  private checkSupport(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.session?.support) return;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(WITHOUT_HOTEL_KEY, targets)) return;
    const mode = this.reflector.getAllAndOverride<"config" | "blocked" | undefined>(
      SUPPORT_KEY,
      targets,
    );
    const reading = request.method === "GET" || request.method === "HEAD";
    if (mode === "blocked" || (!reading && mode !== "config")) {
      throw new ForbiddenException(
        apiError("supportReadOnly", "En modo soporte solo se puede mirar y configurar"),
      );
    }
  }
}
