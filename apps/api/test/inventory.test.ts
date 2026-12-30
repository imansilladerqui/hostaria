import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

type Agent = TestAgent;

const roomTypeId = async (agent: Agent, code: string) => {
  const types = (await agent.get("/api/room-types").expect(200)).body as {
    id: string;
    code: string;
  }[];
  const found = types.find((type) => type.code === code);
  if (!found) throw new Error(`No hay tipo ${code}`);
  return found.id;
};

/** Una habitación recién creada, sin reservas: las del seed ya tienen historial. */
const newRoom = async (agent: Agent, typeCode = "DBL", number = "999") => {
  const created = await agent
    .post("/api/rooms")
    .send({ roomTypeId: await roomTypeId(agent, typeCode), number, floor: 9 })
    .expect(201);
  return created.body as { id: string; number: string };
};

describe("inventario: tipos de habitación y habitaciones", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: Agent;
  let otherHotel: Agent;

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
    owner = await loginAs(app, "direccion@samplecolibri.test");
    otherHotel = await loginAs(app, "direccion@hostalsol.test");
  });

  it("lista los 4 tipos y las 20 habitaciones del seed, ordenados", async () => {
    const types = (await owner.get("/api/room-types").expect(200)).body;
    const rooms = (await owner.get("/api/rooms").expect(200)).body;

    expect(types.map((type: { code: string }) => type.code)).toEqual(["DBL", "DBS", "TPL", "SUI"]);
    expect(rooms).toHaveLength(20);
    expect(rooms[0]).toMatchObject({ number: "101", floor: 1 });
  });

  it("crea un tipo normalizando el código a mayúsculas", async () => {
    const created = await owner
      .post("/api/room-types")
      .send({ code: "fam", name: "Familiar", baseOccupancy: 3, maxOccupancy: 5 })
      .expect(201);

    expect(created.body).toMatchObject({
      code: "FAM",
      description: "",
      sortOrder: 0,
      active: true,
    });
  });

  it("rechaza una ocupación máxima menor que la base", async () => {
    const response = await owner
      .post("/api/room-types")
      .send({ code: "BAD", name: "Mal", baseOccupancy: 3, maxOccupancy: 2 })
      .expect(400);

    expect(response.body.errors.fieldErrors.maxOccupancy).toBeDefined();
  });

  it("no deja repetir un código dentro del hotel (409), pero sí en otro hotel", async () => {
    await owner
      .post("/api/room-types")
      .send({ code: "DBL", name: "Otra", baseOccupancy: 2, maxOccupancy: 2 })
      .expect(409);
    await otherHotel
      .post("/api/room-types")
      .send({ code: "SUI", name: "Suite", baseOccupancy: 2, maxOccupancy: 2 })
      .expect(201);
  });

  it("no deja repetir el número de habitación", async () => {
    const dbl = await roomTypeId(owner, "DBL");
    const response = await owner
      .post("/api/rooms")
      .send({ roomTypeId: dbl, number: "101" })
      .expect(409);
    expect(response.body.message).toBe("Ya existe una habitación con ese número");
  });

  it("no deja crear una habitación con un tipo de otro hotel", async () => {
    const foreignType = await roomTypeId(otherHotel, "DBL");

    const response = await owner
      .post("/api/rooms")
      .send({ roomTypeId: foreignType, number: "999" })
      .expect(400);
    expect(response.body.message).toBe("El tipo de habitación no existe en este hotel");
  });

  it("no deja mover una habitación a un tipo de otro hotel", async () => {
    const foreignType = await roomTypeId(otherHotel, "DBL");
    const room = await newRoom(owner);

    await owner.patch(`/api/rooms/${room.id}`).send({ roomTypeId: foreignType }).expect(400);
  });

  it("responde 404 al tocar un recurso de otro hotel, sin revelar que existe", async () => {
    const foreignType = await roomTypeId(otherHotel, "DBL");

    await owner.patch(`/api/room-types/${foreignType}`).send({ name: "Mío" }).expect(404);
    await owner.delete(`/api/room-types/${foreignType}`).expect(404);
    expect((await otherHotel.get("/api/room-types").expect(200)).body[0].name).toBe("Doble");
  });

  it("no deja borrar un tipo que todavía tiene habitaciones (409)", async () => {
    const dbl = await roomTypeId(owner, "DBL");
    const response = await owner.delete(`/api/room-types/${dbl}`).expect(409);
    expect(response.body.message).toBe("No se puede borrar: está en uso");
  });

  it("borra un tipo sin habitaciones", async () => {
    const created = await owner
      .post("/api/room-types")
      .send({ code: "TMP", name: "Temporal", baseOccupancy: 1, maxOccupancy: 1 })
      .expect(201);
    await owner.delete(`/api/room-types/${created.body.id}`).expect(204);
  });

  it("rechaza un id que no es un UUID", async () => {
    await owner.patch("/api/rooms/no-es-un-uuid").send({ number: "1" }).expect(400);
  });

  it("recepción puede leer pero no cambiar el inventario", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/rooms").expect(200);
    await reception
      .post("/api/room-types")
      .send({ code: "XXX", name: "Nope", baseOccupancy: 1, maxOccupancy: 1 })
      .expect(403);
  });

  describe("modificar y borrar", () => {
    it("modifica una habitación y la cambia a otro tipo del mismo hotel", async () => {
      const suite = await roomTypeId(owner, "SUI");
      const room = await newRoom(owner);

      const updated = await owner
        .patch(`/api/rooms/${room.id}`)
        .send({ number: "101B", floor: 2, roomTypeId: suite, active: false })
        .expect(200);

      expect(updated.body).toEqual({
        id: room.id,
        number: "101B",
        floor: 2,
        roomTypeId: suite,
        active: false,
      });
      const rooms = (await owner.get("/api/rooms").expect(200)).body as {
        id: string;
        number: string;
      }[];
      expect(rooms.find((item) => item.id === room.id)?.number).toBe("101B");
    });

    it("un cambio parcial solo toca los campos enviados", async () => {
      const rooms = (await owner.get("/api/rooms").expect(200)).body as {
        id: string;
        floor: number;
      }[];
      const room = rooms.find((item) => item.floor === 3);
      if (!room) throw new Error("No hay habitaciones en la planta 3");
      await owner.patch(`/api/rooms/${room.id}`).send({ active: false }).expect(200);

      const renamed = await owner
        .patch(`/api/rooms/${room.id}`)
        .send({ number: "399" })
        .expect(200);
      expect(renamed.body).toMatchObject({ number: "399", floor: 3, active: false });
    });

    it("no deja renombrar una habitación con un número que ya existe (409)", async () => {
      const [first, second] = (await owner.get("/api/rooms").expect(200)).body;
      await owner.patch(`/api/rooms/${second.id}`).send({ number: first.number }).expect(409);
    });

    it("rechaza una modificación vacía", async () => {
      const [room] = (await owner.get("/api/rooms").expect(200)).body;
      await owner.patch(`/api/rooms/${room.id}`).send({}).expect(400);
    });

    it("borra una habitación una sola vez: la segunda vez ya no existe", async () => {
      const room = await newRoom(owner);

      await owner.delete(`/api/rooms/${room.id}`).expect(204);
      await owner.delete(`/api/rooms/${room.id}`).expect(404);
      expect((await owner.get("/api/rooms").expect(200)).body).toHaveLength(20);
    });

    it("no deja borrar ni cambiar de tipo una habitación con reservas: protege el historial (409)", async () => {
      const [room] = (await owner.get("/api/rooms").expect(200)).body;
      const suite = await roomTypeId(owner, "SUI");

      await owner.delete(`/api/rooms/${room.id}`).expect(409);
      await owner.patch(`/api/rooms/${room.id}`).send({ roomTypeId: suite }).expect(409);
      // Desactivarla sí se puede: deja de venderse sin perder lo que ya pasó.
      await owner.patch(`/api/rooms/${room.id}`).send({ active: false }).expect(200);
    });

    it("responde 404 al modificar o borrar una habitación de otro hotel", async () => {
      const [foreignRoom] = (await otherHotel.get("/api/rooms").expect(200)).body;

      await owner.patch(`/api/rooms/${foreignRoom.id}`).send({ number: "X1" }).expect(404);
      await owner.delete(`/api/rooms/${foreignRoom.id}`).expect(404);
      expect((await otherHotel.get("/api/rooms").expect(200)).body).toHaveLength(5);
    });

    it("modifica un tipo de habitación", async () => {
      const dbl = await roomTypeId(owner, "DBL");
      const updated = await owner
        .patch(`/api/room-types/${dbl}`)
        .send({ name: "Doble clásica", description: "Vista al patio", sortOrder: 9 })
        .expect(200);

      expect(updated.body).toMatchObject({
        code: "DBL",
        name: "Doble clásica",
        description: "Vista al patio",
      });
    });

    it("no deja cambiar el código de un tipo por uno que ya existe (409)", async () => {
      const dbl = await roomTypeId(owner, "DBL");
      await owner.patch(`/api/room-types/${dbl}`).send({ code: "SUI" }).expect(409);
    });

    it("la base frena una ocupación incoherente que Zod no puede ver en un cambio parcial", async () => {
      // Zod solo ve el campo enviado (max = 1); la base sabe que la base actual es 2.
      const dbl = await roomTypeId(owner, "DBL");

      const response = await owner
        .patch(`/api/room-types/${dbl}`)
        .send({ maxOccupancy: 1 })
        .expect(400);
      expect(response.body.message).toBe("Los datos no cumplen una regla del sistema");
    });
  });
});
