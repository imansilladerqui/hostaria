import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4001";

/**
 * El navegador solo habla con la web (mismo origen). La web reenvía /api/* a la API.
 * Así la cookie de sesión es del mismo sitio y no hace falta abrir CORS con credenciales.
 */
const isDev = process.env.NODE_ENV !== "production";

/**
 * Content-Security-Policy. Scripts con 'unsafe-inline' porque Next mete en línea los datos de
 * cada página; quitarlo exige un nonce por petición, y eso obliga a renderizar todo en cada
 * visita (la landing dejaría de ser estática). En desarrollo, además, 'unsafe-eval' y el
 * websocket de la recarga en caliente.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // Cloudflare Turnstile (la prueba anti-bots del formulario de alta): su script y su iframe.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com`,
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  /*
   * React Compiler: memoiza componentes y hooks automáticamente (lo que haríamos a mano con
   * useMemo, useCallback y memo), y lo hace mejor: analiza qué depende de qué en el build.
   */
  reactCompiler: true,
  // Tailwind 4 compila con el cargador de Turbopack, sin PostCSS.
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
  /*
   * Cabeceras de seguridad de las páginas (la API ya las pone con helmet):
   * - nadie puede meter el panel en un iframe (evita el «clickjacking»);
   * - el navegador no adivina tipos de archivo;
   * - al salir a otra web no se manda la URL completa (puede llevar el id de una reserva);
   * - cámara, micrófono y ubicación para nadie.
   * - CSP: la web solo carga scripts, estilos, fuentes e imágenes de sí misma y solo habla con
   *   su propio origen (la API va por /api). Ni plugins, ni otra web metiéndola en un marco, ni
   *   formularios que manden datos fuera.
   */
  poweredByHeader: false,
  async headers() {
    return [
      {
        // /api no: la API pone sus propias cabeceras (y la documentación de /api/docs carga de un CDN).
        source: "/((?!api/).*)",
        headers: [
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
