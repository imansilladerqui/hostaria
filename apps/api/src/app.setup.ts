import type { INestApplication } from "@nestjs/common";
import { Scalar } from "@scalar/express-api-reference";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";

/**
 * Configuración HTTP compartida por main.ts y por los tests de integración,
 * para que los tests prueben exactamente la misma app que se despliega.
 */
export const setupApp = (app: INestApplication) => {
  // Documentación navegable en /api/docs, solo fuera de producción. Va antes de helmet
  // porque la página carga su JavaScript desde un CDN, que la política de helmet bloquearía.
  if (process.env.NODE_ENV !== "production") {
    app.use("/api/docs", Scalar({ url: "/api/openapi.json", pageTitle: "hostar.ia API" }));
  }
  // La web reenvía /api a esta API desde la misma máquina. Solo de ese salto (loopback) nos
  // fiamos de X-Forwarded-For: así `request.ip` es la del navegador y no la del servidor web,
  // y nadie de fuera puede inventarse una IP mandando esa cabecera.
  (app.getHttpAdapter().getInstance() as { set: (key: string, value: unknown) => void }).set(
    "trust proxy",
    "loopback",
  );
  // Importar reservas manda hasta 2.000 filas en un JSON: el tope por defecto (100 KB) no llega.
  // Solo esa ruta: el resto (login incluido) sigue con 100 KB, que cuesta más tumbar a golpe de
  // cuerpos enormes. Va antes que el lector de Nest, que ve el cuerpo ya leído y no lo repite.
  // Envuelto en otra función a propósito: Nest no pone su lector general si ya ve uno llamado
  // «jsonParser», y entonces el resto de rutas se quedaría sin leer el cuerpo.
  const importJson = express.json({ limit: "2mb" });
  app.use(
    "/api/ai/import",
    (request: express.Request, response: express.Response, next: express.NextFunction) =>
      importJson(request, response, next),
  );
  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix("api");
  app.enableShutdownHooks();
  return app;
};
