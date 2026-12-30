import { placeholdersOf, TRANSLATION_KEYS } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { platformEvents, translations } from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const ADMIN = "direccion@samplecolibri.test";

describe("traducciones: los textos viven en la base y se editan en la consola", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let original: { es: Record<string, string>; en: Record<string, string> };

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
    const server = app.getHttpServer();
    original = {
      es: (await request(server).get("/api/translations/es").expect(200)).body,
      en: (await request(server).get("/api/translations/en").expect(200)).body,
    };
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  // Cada test empieza con los textos de la migración: lo que un test cambia, se deshace.
  beforeEach(async () => {
    await resetDatabase(db);
    const touched = await db
      .select({ key: translations.key, locale: translations.locale })
      .from(translations)
      .where(isNotNull(translations.updatedAt));
    for (const row of touched)
      await db
        .update(translations)
        .set({
          text: original[row.locale as "es" | "en"][row.key] ?? "",
          updatedAt: null,
          updatedBy: null,
        })
        .where(and(eq(translations.key, row.key), eq(translations.locale, row.locale)));
  });

  it("la migración trae exactamente las claves del código, en los dos idiomas", () => {
    const keys = [...TRANSLATION_KEYS].sort();
    expect(Object.keys(original.es).sort()).toEqual(keys);
    expect(Object.keys(original.en).sort()).toEqual(keys);
  });

  it("cada texto en inglés lleva las mismas variables que el castellano", () => {
    const mismatched = TRANSLATION_KEYS.filter(
      (key) =>
        placeholdersOf(original.es[key] ?? "").join() !==
        placeholdersOf(original.en[key] ?? "").join(),
    );
    expect(mismatched).toEqual([]);
  });

  it("los textos se leen sin sesión; un idioma que no existe, 404", async () => {
    const server = app.getHttpServer();
    expect(original.es["landing.hero.badge"]).toContain("**IA incluida**");
    await request(server).get("/api/translations/fr").expect(404);
  });

  it("solo el equipo de la plataforma ve y cambia los textos (al resto, 404)", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/platform/translations").expect(404);
    await reception
      .put("/api/platform/translations")
      .send({ key: "common.save", locale: "es", text: "Vale" })
      .expect(404);
  });

  it("cambiar un texto se ve al momento, dice quién fue y queda en el registro con el de antes", async () => {
    const admin = await loginAs(app, ADMIN);
    const response = await admin
      .put("/api/platform/translations")
      .send({ key: "common.save", locale: "es", text: "Guardar cambios" })
      .expect(200);
    expect(response.body).toMatchObject({
      key: "common.save",
      es: "Guardar cambios",
      en: original.en["common.save"],
      updatedBy: expect.any(String),
    });
    const fresh = await request(app.getHttpServer()).get("/api/translations/es").expect(200);
    expect(fresh.body["common.save"]).toBe("Guardar cambios");
    const [event] = await db
      .select()
      .from(platformEvents)
      .orderBy(desc(platformEvents.createdAt))
      .limit(1);
    expect(event).toMatchObject({
      action: "translation_updated",
      target: "common.save (es)",
      detail: "«Guardar» → «Guardar cambios»",
    });
  });

  it("no deja perder una variable, dejar un ** abierto, vaciar un texto ni inventar claves", async () => {
    const admin = await loginAs(app, ADMIN);
    const key = TRANSLATION_KEYS.find(
      (candidate) => placeholdersOf(original.es[candidate] ?? "").length,
    );
    if (!key) throw new Error("ningún texto con variables");
    const lost = await admin
      .put("/api/platform/translations")
      .send({ key, locale: "es", text: "Sin variables" })
      .expect(400);
    expect(lost.body.code).toBe("translation_placeholders");
    const bold = await admin
      .put("/api/platform/translations")
      .send({ key: "landing.hero.badge", locale: "es", text: "**Con tu IA El software" })
      .expect(400);
    expect(bold.body.code).toBe("translation_bold");
    const empty = await admin
      .put("/api/platform/translations")
      .send({ key: "common.save", locale: "en", text: "  " })
      .expect(400);
    expect(empty.body.code).toBe("translation_empty");
    await admin
      .put("/api/platform/translations")
      .send({ key: "no.existe", locale: "es", text: "Hola" })
      .expect(404);
  });
});
