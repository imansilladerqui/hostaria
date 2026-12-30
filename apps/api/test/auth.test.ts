import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashSessionToken, SESSION_COOKIE } from "../src/auth/sessionToken.js";
import type { Database } from "../src/db/client.js";
import { sessions } from "../src/db/schema.js";
import { TEST_PASSWORD } from "./fixtures.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const OWNER = "direccion@samplecolibri.test";

describe("autenticación", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  beforeEach(async () => {
    await resetDatabase(db);
  });

  it("inicia sesión con credenciales correctas y deja una cookie httpOnly", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: OWNER, password: TEST_PASSWORD })
      .expect(204);

    const cookie = response.get("Set-Cookie")?.[0] ?? "";
    expect(cookie).toContain(`${SESSION_COOKIE}=`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("acepta el email en mayúsculas", async () => {
    await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: OWNER.toUpperCase(), password: TEST_PASSWORD })
      .expect(204);
  });

  it("da el mismo error para contraseña incorrecta y para email inexistente", async () => {
    const wrongPassword = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: OWNER, password: "no-es-esta" })
      .expect(401);
    const unknownEmail = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "nadie@samplecolibri.test", password: "no-es-esta" })
      .expect(401);

    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  it("rechaza un body inválido con 400 y el detalle por campo", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "no-es-un-email", password: "" })
      .expect(400);

    expect(Object.keys(response.body.errors.fieldErrors)).toEqual(
      expect.arrayContaining(["email", "password"]),
    );
  });

  it("devuelve quién eres, tu hotel y tu rol", async () => {
    const agent = await loginAs(app, OWNER);
    const response = await agent.get("/api/auth/me").expect(200);

    expect(response.body).toMatchObject({
      user: { email: OWNER, name: "Marta Ruiz" },
      hotel: { name: "sample_colibri" },
      role: "owner",
    });
  });

  it("guarda el idioma en el usuario, se lo devuelve en /me y le deja la cookie", async () => {
    const agent = await loginAs(app, OWNER);
    const saved = await agent.patch("/api/auth/me").send({ locale: "en" }).expect(200);
    expect(saved.body.user.locale).toBe("en");
    expect(String(saved.headers["set-cookie"])).toContain("hostaria_locale=en");
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.user.locale).toBe("en");
    // Otro navegador: al iniciar sesión recibe ya la cookie de su idioma.
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: OWNER, password: TEST_PASSWORD })
      .expect(204);
    expect(String(login.headers["set-cookie"])).toContain("hostaria_locale=en");
    await agent.patch("/api/auth/me").send({ locale: "fr" }).expect(400);
    await agent.patch("/api/auth/me").send({ locale: "es" }).expect(200);
  });

  it("guarda el hash del token, nunca el token", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: OWNER, password: TEST_PASSWORD })
      .expect(204);
    const token = /hostaria_session=([^;]+)/.exec(response.get("Set-Cookie")?.[0] ?? "")?.[1] ?? "";

    const byHash = await db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, hashSessionToken(token)));
    const byToken = await db.select().from(sessions).where(eq(sessions.tokenHash, token));
    expect(byHash).toHaveLength(1);
    expect(byToken).toHaveLength(0);
  });

  it("protege las rutas privadas por defecto", async () => {
    await request(app.getHttpServer()).get("/api/auth/me").expect(401);
    await request(app.getHttpServer()).get("/api/hotel").expect(401);
  });

  it("deja pasar las rutas marcadas como públicas", async () => {
    await request(app.getHttpServer()).get("/api/health").expect(200, { status: "ok" });
  });

  it("rechaza una sesión caducada", async () => {
    const agent = await loginAs(app, OWNER);
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });

    await agent.get("/api/auth/me").expect(401);
  });

  it("cierra la sesión y la borra de la base", async () => {
    const agent = await loginAs(app, OWNER);
    await agent.post("/api/auth/logout").expect(204);

    await agent.get("/api/auth/me").expect(401);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("frena a quien prueba contraseñas: al sexto fallo responde 429, aunque acierte", async () => {
    for (let attempt = 0; attempt < 5; attempt++)
      await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({ email: "limpieza@samplecolibri.test", password: "no-es-la-contraseña" })
        .expect(401);
    const blocked = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "limpieza@samplecolibri.test", password: TEST_PASSWORD })
      .expect(429);
    expect(blocked.body.message).toContain("Demasiados intentos");
  });
});
