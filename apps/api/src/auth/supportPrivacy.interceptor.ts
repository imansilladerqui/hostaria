import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { map } from "rxjs";
import { PLATFORM_ADMIN_KEY, SUPPORT_KEY, WITHOUT_HOTEL_KEY } from "./decorators.js";

/**
 * Lo que el modo soporte no ve de los huéspedes: documentos, contacto, direcciones y NIF. Los
 * nombres y las fechas quedan, que hacen falta para entender una reserva. Los de contacto pasan
 * a null (los esquemas ya los admiten vacíos); el resto, a «•••».
 */
const HIDDEN: Record<string, null | string> = {
  documentNumber: "•••",
  documentSupport: "•••",
  address: "•••",
  postalCode: "•••",
  taxId: "•••",
  email: null,
  phone: null,
  guestEmail: null,
  guestPhone: null,
};

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

const hide = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(hide);
  if (!isPlain(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      key in HIDDEN && inner !== null ? HIDDEN[key] : hide(inner),
    ]),
  );
};

/**
 * En modo soporte, tapa los datos personales de las respuestas del hotel. No toca las rutas
 * de configuración («config»): ahí `email` o `address` son los del hotel o su equipo, y hacen
 * falta para configurarlo. Tampoco las de la consola ni las de la propia cuenta del admin.
 */
@Injectable()
export class SupportPrivacyInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    const targets = [context.getHandler(), context.getClass()];
    const exempt =
      !request.session?.support ||
      this.reflector.getAllAndOverride(SUPPORT_KEY, targets) === "config" ||
      this.reflector.getAllAndOverride<boolean>(WITHOUT_HOTEL_KEY, targets) ||
      this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN_KEY, targets);
    return exempt ? next.handle() : next.handle().pipe(map(hide));
  }
}
