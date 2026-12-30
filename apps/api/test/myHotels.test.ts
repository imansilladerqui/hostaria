import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

describe("mis hoteles: varios hoteles en una sesión", () => {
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

  it("lista solo los hoteles donde tienes un rol, con el estado de hoy", async () => {
    const marta = await loginAs(app, "direccion@samplecolibri.test");
    const { body } = await marta.get("/api/my-hotels").expect(200);

    expect(body.map((hotel: { name: string }) => hotel.name)).toEqual([
      "Hostal Sol",
      "sample_colibri",
    ]);
    const colibri = body.find((hotel: { name: string }) => hotel.name === "sample_colibri");
    expect(colibri).toMatchObject({ role: "owner", current: true, rooms: 20 });
    expect(colibri.revenueCents).toBeGreaterThan(0);
    expect(body.find((hotel: { name: string }) => hotel.name === "Hostal Sol")).toMatchObject({
      role: "reception",
      current: false,
    });

    const luis = await loginAs(app, "direccion@hostalsol.test");
    const { body: own } = await luis.get("/api/my-hotels").expect(200);
    expect(own).toHaveLength(1);
  });

  it("cambia de hotel sin cerrar la sesión, y el rol cambia con él", async () => {
    const marta = await loginAs(app, "direccion@samplecolibri.test");
    const { body: hotels } = await marta.get("/api/my-hotels").expect(200);
    const sol = hotels.find((hotel: { name: string }) => hotel.name === "Hostal Sol");

    const { body: me } = await marta.post("/api/my-hotels/current").send({ hotelId: sol.id });
    expect(me).toMatchObject({ hotel: { name: "Hostal Sol" }, role: "reception" });

    expect((await marta.get("/api/hotel").expect(200)).body.name).toBe("Hostal Sol");
    // En el Hostal Sol es recepción: no puede tocar los datos del hotel.
    await marta.patch("/api/hotel").send({ name: "Otro" }).expect(403);
  });

  it("no deja entrar en un hotel donde no tienes rol", async () => {
    const luis = await loginAs(app, "direccion@hostalsol.test");
    const marta = await loginAs(app, "direccion@samplecolibri.test");
    const { body: martaHotels } = await marta.get("/api/my-hotels").expect(200);
    const colibri = martaHotels.find((hotel: { name: string }) => hotel.name === "sample_colibri");

    await luis.post("/api/my-hotels/current").send({ hotelId: colibri.id }).expect(403);
    expect((await luis.get("/api/hotel").expect(200)).body.name).toBe("Hostal Sol");
  });

  it("al volver a entrar, abre el último hotel que usaste", async () => {
    const first = await loginAs(app, "direccion@samplecolibri.test");
    const { body: hotels } = await first.get("/api/my-hotels").expect(200);
    const sol = hotels.find((hotel: { name: string }) => hotel.name === "Hostal Sol");
    await first.post("/api/my-hotels/current").send({ hotelId: sol.id }).expect(200);

    const again = await loginAs(app, "direccion@samplecolibri.test");
    expect((await again.get("/api/auth/me").expect(200)).body.hotel.name).toBe("Hostal Sol");
  });

  it("dirección da de alta otro hotel y entra en él para su Bienvenida", async () => {
    const marta = await loginAs(app, "direccion@samplecolibri.test");
    const hotel = {
      name: "Hotel Mirador",
      legalName: "Mirador Hoteles SL",
      taxId: "B12345674",
      address: "Calle Mayor 1, Cuenca",
    };
    const { body: me } = await marta.post("/api/my-hotels").send(hotel).expect(201);
    expect(me).toMatchObject({
      hotel: { name: "Hotel Mirador", onboarded: false },
      role: "owner",
    });

    // Bienvenida: cuenta y datos del hotel hechos; faltan sus habitaciones o reservas.
    const { body: onboarding } = await marta.get("/api/onboarding").expect(200);
    expect(onboarding.steps).toEqual([
      { key: "account", done: true },
      { key: "hotel", done: true },
      { key: "import", done: false },
    ]);
    const { body: hotels } = await marta.get("/api/my-hotels").expect(200);
    expect(hotels.map((row: { name: string }) => row.name)).toContain("Hotel Mirador");
    await marta
      .post("/api/my-hotels")
      .send({ ...hotel, taxId: "" })
      .expect(400);
  });

  it("recepción no puede dar de alta hoteles", async () => {
    const marta = await loginAs(app, "direccion@samplecolibri.test");
    const { body: hotels } = await marta.get("/api/my-hotels").expect(200);
    const sol = hotels.find((hotel: { name: string }) => hotel.name === "Hostal Sol");
    await marta.post("/api/my-hotels/current").send({ hotelId: sol.id }).expect(200);
    await marta
      .post("/api/my-hotels")
      .send({ name: "Otro", legalName: "Otro SL", taxId: "B87654323", address: "Calle 2, Soria" })
      .expect(403);
  });
});
