import type { Role } from "@hostaria/shared";
import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Request } from "express";
import type { SessionContext } from "./sessionContext.js";

export const IS_PUBLIC = "isPublic";
/** Marca una ruta como pública: el SessionGuard no pide sesión. Todo lo demás es privado por defecto. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = "roles";
/** Restringe una ruta a ciertos roles del hotel. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const PLATFORM_ADMIN_KEY = "platformAdmin";
/**
 * Solo el equipo de hostar.ia (tabla platform_admins). Va aparte de @Roles: ser admin de la
 * plataforma no es un rol dentro de un hotel, ni dirigir un hotel te hace admin.
 */
export const PlatformAdmin = () => SetMetadata(PLATFORM_ADMIN_KEY, true);

export const WITHOUT_HOTEL_KEY = "withoutHotel";
/**
 * La ruta también vale para una sesión SIN hotel (un admin de la plataforma que no trabaja en
 * ninguno): la consola, «quién soy» y cerrar sesión. Las demás exigen hotel: el guard las
 * cierra con 403, y su controlador recibe siempre un SessionContext con hotel y rol.
 * En estas rutas, el parámetro de la sesión se tipa como AnySession.
 */
export const WithoutHotel = () => SetMetadata(WITHOUT_HOTEL_KEY, true);

/**
 * Inyecta la sesión actual en el parámetro de un controlador. En una ruta normal es un
 * SessionContext con hotel (el guard ya rechazó las que no lo tienen).
 */
export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionContext => {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.session) {
      throw new Error("CurrentSession usado en una ruta sin SessionGuard");
    }
    return request.session as SessionContext;
  },
);

export const SUPPORT_KEY = "support";
/**
 * Qué puede hacer el modo soporte en una ruta. Sin marca: mirar (GET) sí, cambiar no.
 * - "config": también cambiar; es configuración del hotel (ajustes, habitaciones, integraciones).
 *   Sus respuestas no llevan datos de huéspedes, así que no se ocultan campos.
 * - "blocked": ni mirar (exportaciones con datos personales, por ejemplo).
 * La marca del método manda sobre la del controlador.
 */
export const Support = (mode: "config" | "blocked") => SetMetadata(SUPPORT_KEY, mode);
