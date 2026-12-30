import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { memberships } from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

describe("acceso por hotel y por rol", () => {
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

  it("cada usuario ve solo el hotel de su sesión", async () => {
    const colibri = await loginAs(app, "direccion@samplecolibri.test");
    const sol = await loginAs(app, "direccion@hostalsol.test");

    const fromColibri = await colibri.get("/api/hotel").expect(200);
    const fromSol = await sol.get("/api/hotel").expect(200);

    expect(fromColibri.body.name).toBe("sample_colibri");
    expect(fromSol.body.name).toBe("Hostal Sol");
    expect(fromColibri.body.id).not.toBe(fromSol.body.id);
  });

  it("un cambio en un hotel no toca el otro", async () => {
    const colibri = await loginAs(app, "direccion@samplecolibri.test");
    const sol = await loginAs(app, "direccion@hostalsol.test");

    await colibri.patch("/api/hotel").send({ name: "sample_colibri mar" }).expect(200);

    expect((await sol.get("/api/hotel").expect(200)).body.name).toBe("Hostal Sol");
  });

  it("ignora un id de hotel colado en el body", async () => {
    const colibri = await loginAs(app, "direccion@samplecolibri.test");
    const sol = await loginAs(app, "direccion@hostalsol.test");
    const solId = (await sol.get("/api/hotel").expect(200)).body.id;

    await colibri.patch("/api/hotel").send({ id: solId, name: "Intento" }).expect(200);

    expect((await sol.get("/api/hotel").expect(200)).body.name).toBe("Hostal Sol");
  });

  it("solo dirección puede cambiar los datos del hotel", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    const housekeeping = await loginAs(app, "limpieza@samplecolibri.test");

    await reception.get("/api/hotel").expect(200);
    await reception.patch("/api/hotel").send({ name: "Otro" }).expect(403);
    await housekeeping.patch("/api/hotel").send({ name: "Otro" }).expect(403);
  });

  it("valida los cambios con el esquema compartido", async () => {
    const owner = await loginAs(app, "direccion@samplecolibri.test");

    await owner.patch("/api/hotel").send({}).expect(400);
    await owner.patch("/api/hotel").send({ name: "A" }).expect(400);
  });

  it("si a alguien le quitan el acceso, su sesión deja de valer", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/hotel").expect(200);

    await db.delete(memberships);

    await reception.get("/api/hotel").expect(401);
  });
});
