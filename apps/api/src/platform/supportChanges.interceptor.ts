import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { concatMap, from, map } from "rxjs";
import { PLATFORM_ADMIN_KEY, WITHOUT_HOTEL_KEY } from "../auth/decorators.js";
import { SupportService } from "./support.service.js";

/**
 * Cada cambio que el admin hace dentro de un hotel en modo soporte queda en el registro de la
 * plataforma. Solo los que salen bien (lo que falla no cambió nada) y solo los del hotel: lo
 * de la consola ya se apunta por su lado.
 */
@Injectable()
export class SupportChangesInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly support: SupportService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    const session = request.session;
    const targets = [context.getHandler(), context.getClass()];
    const tracked =
      session?.support &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      !this.reflector.getAllAndOverride<boolean>(WITHOUT_HOTEL_KEY, targets) &&
      !this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN_KEY, targets);
    if (!tracked) return next.handle();
    const path = request.originalUrl.split("?")[0] ?? request.originalUrl;
    return next
      .handle()
      .pipe(
        concatMap((body) =>
          from(this.support.recordChange(session, request.method, path)).pipe(map(() => body)),
        ),
      );
  }
}
