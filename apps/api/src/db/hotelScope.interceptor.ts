import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { Request } from "express";
import { from, lastValueFrom } from "rxjs";
import { type Database, DB_ROOT } from "./client.js";
import { withHotel } from "./hotelScope.js";

/**
 * Corre después de los guards: si la petición tiene sesión, todo el controlador se ejecuta en
 * una transacción con el hotel de la sesión (RLS). Si algo falla, la transacción se deshace
 * entera: una petición nunca deja datos a medias.
 */
@Injectable()
export class HotelScopeInterceptor implements NestInterceptor {
  constructor(@Inject(DB_ROOT) private readonly root: Database) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const hotelId = context.switchToHttp().getRequest<Request>().session?.hotel?.id;
    if (!hotelId) return next.handle();
    return from(
      withHotel(this.root, hotelId, () =>
        lastValueFrom(next.handle(), { defaultValue: undefined }),
      ),
    );
  }
}
