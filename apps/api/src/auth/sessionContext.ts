import type { Role, UserLocale } from "@hostaria/shared";

/**
 * Lo que sabemos de quien hace la petición. El hotelId sale SIEMPRE de aquí, nunca del body
 * ni de la URL: así un usuario no puede pedir datos de otro hotel cambiando un parámetro.
 */
export interface SessionContext {
  sessionId: string;
  user: {
    id: string;
    email: string;
    name: string;
    firstName: string;
    lastName: string;
    locale: UserLocale | null;
  };
  hotel: { id: string; name: string; onboarded: boolean };
  role: Role;
  /** Es del equipo de hostar.ia (platform_admins). No depende del hotel. */
  platformAdmin: boolean;
  /**
   * Modo soporte: un admin dentro de un hotel que no es suyo. Ve lo que ve dirección, pero solo
   * para mirar y configurar; el RolesGuard cierra el resto y se ocultan los datos personales.
   */
  support: boolean;
}

/**
 * Cualquier sesión válida, también la de un admin de la plataforma sin hotel. Solo la ven las
 * rutas marcadas con @WithoutHotel(); al resto el guard les garantiza un SessionContext entero.
 */
export type AnySession = Omit<SessionContext, "hotel" | "role"> & {
  hotel: SessionContext["hotel"] | null;
  role: Role | null;
};

declare module "express" {
  interface Request {
    session?: AnySession;
  }
}
