import { type NextRequest, NextResponse } from "next/server";
/**
 * Comprobación optimista: sin cookie de sesión, ni siquiera pintamos el panel.
 * No es la seguridad de verdad (eso lo decide la API con cada petición); solo evita
 * enseñar un panel vacío a quien no ha iniciado sesión.
 */
export const proxy = (request: NextRequest) => {
  if (!request.cookies.has("hostaria_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
};

export const config = {
  // Todas las pantallas del panel. Una pantalla nueva sin añadir aquí sigue protegida por la
  // API (devolvería 401), pero pintaría su esqueleto vacío antes de mandar al login.
  matcher: [
    "/bienvenida/:path*",
    "/plataforma/:path*",
    "/resumen/:path*",
    "/planning/:path*",
    "/llegadas/:path*",
    "/reservas/:path*",
    "/huespedes/:path*",
    "/facturas/:path*",
    "/propuestas/:path*",
    "/hostaria/:path*",
    "/tarifas/:path*",
    "/ajustes/:path*",
    "/mis-hoteles/:path*",
    "/mi-cuenta/:path*",
  ],
};
