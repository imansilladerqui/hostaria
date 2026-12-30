import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildOpenApiDocument } from "../src/openapi/document.js";
import { createTestApp } from "./testApp.js";

interface ExpressLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** "PATCH /api/rooms/{id}" por cada ruta que Nest registró en Express. */
const registeredRoutes = (app: INestApplication) => {
  const router = app.getHttpAdapter().getInstance().router as { stack: ExpressLayer[] };
  return router.stack.flatMap((layer) =>
    layer.route
      ? Object.keys(layer.route.methods).map(
          (method) => `${method.toUpperCase()} ${layer.route?.path.replace(/:(\w+)/g, "{$1}")}`,
        )
      : [],
  );
};

const documentedRoutes = () =>
  Object.entries(buildOpenApiDocument().paths ?? {}).flatMap(([path, item]) =>
    Object.keys(item ?? {}).map((method) => `${method.toUpperCase()} ${path}`),
  );

describe("contrato OpenAPI", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("documenta exactamente las rutas que existen: ni una de más ni una de menos", () => {
    expect(documentedRoutes().sort()).toEqual(registeredRoutes(app).sort());
  });

  it("se sirve en /api/openapi.json sin sesión", async () => {
    const response = await request(app.getHttpServer()).get("/api/openapi.json").expect(200);
    expect(response.body.openapi).toBe("3.1.0");
  });
});
