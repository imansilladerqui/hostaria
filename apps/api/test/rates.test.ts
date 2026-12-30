import { addDays } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

type Agent = TestAgent;

const idByCode = async (agent: Agent, path: string, code: string) => {
  const items = (await agent.get(path).expect(200)).body as { id: string; code: string }[];
  const found = items.find((item) => item.code === code);
  if (!found) throw new Error(`No hay ${code} en ${path}`);
  return found.id;
};

describe("tarifas: políticas, planes y precio por día", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: Agent;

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
  });

  it("cambia el precio solo en los días de la semana pedidos", async () => {
    const ratePlanId = await idByCode(owner, "/api/rate-plans", "FLEX");
    const dbl = await idByCode(owner, "/api/room-types", "DBL");

    // 2027-03-01 es lunes: la semana del 1 al 7 tiene un viernes (5) y un sábado (6).
    const result = await owner
      .put("/api/rates")
      .send({
        ratePlanId,
        roomTypeIds: [dbl],
        from: "2027-03-01",
        to: "2027-03-07",
        weekdays: [5, 6],
        amountCents: 19900,
      })
      .expect(200);
    expect(result.body).toEqual({ updated: 2 });

    const week = (await owner.get("/api/rates?from=2027-03-01&to=2027-03-07").expect(200)).body as {
      ratePlanId: string;
      roomTypeId: string;
      date: string;
      amountCents: number;
    }[];
    const dblFlex = week.filter(
      (rate) => rate.ratePlanId === ratePlanId && rate.roomTypeId === dbl,
    );
    const changed = dblFlex.filter((rate) => rate.amountCents === 19900).map((rate) => rate.date);
    expect(changed).toEqual(["2027-03-05", "2027-03-06"]);
  });

  it("crea precios donde no existían y los sobrescribe al repetir (idempotente)", async () => {
    const ratePlanId = await idByCode(owner, "/api/rate-plans", "FLEX");
    const dbl = await idByCode(owner, "/api/room-types", "DBL");
    const farFuture = addDays(new Date().toISOString().slice(0, 10), 500);
    const body = {
      ratePlanId,
      roomTypeIds: [dbl],
      from: farFuture,
      to: addDays(farFuture, 2),
      amountCents: 10000,
    };

    await owner.put("/api/rates").send(body).expect(200, { updated: 3 });
    await owner.put("/api/rates").send(body).expect(200, { updated: 3 });

    const rates = (
      await owner.get(`/api/rates?from=${farFuture}&to=${addDays(farFuture, 2)}`).expect(200)
    ).body;
    expect(rates).toHaveLength(3);
  });

  it("no acepta un plan de otro hotel", async () => {
    const sol = await loginAs(app, "direccion@hostalsol.test");
    const foreignPlan = await idByCode(sol, "/api/rate-plans", "FLEX");
    const dbl = await idByCode(owner, "/api/room-types", "DBL");

    await owner
      .put("/api/rates")
      .send({
        ratePlanId: foreignPlan,
        roomTypeIds: [dbl],
        from: "2027-03-01",
        to: "2027-03-02",
        amountCents: 1000,
      })
      .expect(400);
  });

  it("limita los rangos: 92 días al consultar, 366 al cambiar", async () => {
    await owner.get("/api/rates?from=2027-01-01&to=2027-06-01").expect(400);
    await owner.get("/api/rates?from=2027-01-10&to=2027-01-01").expect(400);

    const ratePlanId = await idByCode(owner, "/api/rate-plans", "FLEX");
    const dbl = await idByCode(owner, "/api/room-types", "DBL");
    await owner
      .put("/api/rates")
      .send({
        ratePlanId,
        roomTypeIds: [dbl],
        from: "2027-01-01",
        to: "2028-06-01",
        amountCents: 1000,
      })
      .expect(400);
  });

  it("guarda el dinero en céntimos enteros y rechaza decimales", async () => {
    const ratePlanId = await idByCode(owner, "/api/rate-plans", "FLEX");
    const dbl = await idByCode(owner, "/api/room-types", "DBL");
    await owner
      .put("/api/rates")
      .send({
        ratePlanId,
        roomTypeIds: [dbl],
        from: "2027-03-01",
        to: "2027-03-01",
        amountCents: 85.5,
      })
      .expect(400);
  });

  it("no deja borrar una política que usa algún plan (409)", async () => {
    const policies = (await owner.get("/api/cancellation-policies").expect(200)).body as {
      id: string;
    }[];
    await owner.delete(`/api/cancellation-policies/${policies[0]?.id}`).expect(409);
  });

  it("al borrar un plan sin reservas se borran sus precios", async () => {
    const policies = (await owner.get("/api/cancellation-policies").expect(200)).body as {
      id: string;
    }[];
    const plan = await owner
      .post("/api/rate-plans")
      .send({
        code: "TEMP",
        name: "Temporal",
        mealPlan: "room_only",
        cancellationPolicyId: policies[0]?.id,
      })
      .expect(201);
    const dbl = await idByCode(owner, "/api/room-types", "DBL");
    await owner
      .put("/api/rates")
      .send({
        ratePlanId: plan.body.id,
        roomTypeIds: [dbl],
        from: "2027-03-01",
        to: "2027-03-03",
        amountCents: 9000,
      })
      .expect(200);

    await owner.delete(`/api/rate-plans/${plan.body.id}`).expect(204);

    const after = (await owner.get("/api/rates?from=2027-03-01&to=2027-03-03").expect(200))
      .body as {
      ratePlanId: string;
    }[];
    expect(after.some((rate) => rate.ratePlanId === plan.body.id)).toBe(false);
  });

  it("no deja borrar un plan que ya se ha vendido (409)", async () => {
    const nrf = await idByCode(owner, "/api/rate-plans", "NRF");
    await owner.delete(`/api/rate-plans/${nrf}`).expect(409);
  });

  it("crea un plan con una política no reembolsable", async () => {
    const policy = await owner
      .post("/api/cancellation-policies")
      .send({ name: "Oferta cerrada", freeCancellationDays: null, penalty: "full_stay" })
      .expect(201);
    const plan = await owner
      .post("/api/rate-plans")
      .send({
        code: "promo_web",
        name: "Promo web",
        mealPlan: "breakfast",
        cancellationPolicyId: policy.body.id,
      })
      .expect(201);
    expect(plan.body).toMatchObject({ code: "PROMO_WEB", mealPlan: "breakfast" });
  });

  it("recepción puede consultar precios pero no cambiarlos", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/rates?from=2027-03-01&to=2027-03-02").expect(200);
    await reception.put("/api/rates").send({}).expect(403);
  });

  describe("modificar y borrar políticas y planes", () => {
    const policyByName = async (agent: Agent, name: string) => {
      const policies = (await agent.get("/api/cancellation-policies").expect(200)).body as {
        id: string;
        name: string;
      }[];
      const found = policies.find((policy) => policy.name === name);
      if (!found) throw new Error(`No hay política ${name}`);
      return found.id;
    };

    it("modifica una política de cancelación", async () => {
      const flexible = await policyByName(owner, "Flexible");
      const updated = await owner
        .patch(`/api/cancellation-policies/${flexible}`)
        .send({ name: "Flexible 7 días", freeCancellationDays: 7 })
        .expect(200);

      expect(updated.body).toMatchObject({
        name: "Flexible 7 días",
        freeCancellationDays: 7,
        penalty: "first_night",
      });
    });

    it("no deja dos políticas con el mismo nombre (409)", async () => {
      const flexible = await policyByName(owner, "Flexible");
      const response = await owner
        .patch(`/api/cancellation-policies/${flexible}`)
        .send({ name: "No reembolsable" })
        .expect(409);
      expect(response.body.message).toBe("Ya existe una política con ese nombre");
    });

    it("borra una política que no usa ningún plan", async () => {
      const created = await owner
        .post("/api/cancellation-policies")
        .send({ name: "Temporal", freeCancellationDays: 1, penalty: "first_night" })
        .expect(201);

      await owner.delete(`/api/cancellation-policies/${created.body.id}`).expect(204);
      await owner.delete(`/api/cancellation-policies/${created.body.id}`).expect(404);
    });

    it("responde 404 con políticas de otro hotel", async () => {
      const sol = await loginAs(app, "direccion@hostalsol.test");
      const foreign = await policyByName(sol, "Flexible");

      await owner.patch(`/api/cancellation-policies/${foreign}`).send({ name: "Mía" }).expect(404);
      await owner.delete(`/api/cancellation-policies/${foreign}`).expect(404);
    });

    it("modifica un plan y le cambia la política", async () => {
      const flex = await idByCode(owner, "/api/rate-plans", "FLEX");
      const nonRefundable = await policyByName(owner, "No reembolsable");

      const updated = await owner
        .patch(`/api/rate-plans/${flex}`)
        .send({
          name: "Flexible web",
          mealPlan: "half_board",
          cancellationPolicyId: nonRefundable,
          active: false,
        })
        .expect(200);

      expect(updated.body).toMatchObject({
        code: "FLEX",
        name: "Flexible web",
        mealPlan: "half_board",
        cancellationPolicyId: nonRefundable,
        active: false,
      });
    });

    it("no deja asignar a un plan la política de otro hotel", async () => {
      const sol = await loginAs(app, "direccion@hostalsol.test");
      const foreignPolicy = await policyByName(sol, "Flexible");
      const flex = await idByCode(owner, "/api/rate-plans", "FLEX");

      const response = await owner
        .patch(`/api/rate-plans/${flex}`)
        .send({ cancellationPolicyId: foreignPolicy })
        .expect(400);
      expect(response.body.message).toBe("La política de cancelación no existe en este hotel");
    });

    it("no deja repetir el código de un plan (409)", async () => {
      const flex = await idByCode(owner, "/api/rate-plans", "FLEX");
      await owner.patch(`/api/rate-plans/${flex}`).send({ code: "NRF" }).expect(409);
    });

    it("responde 404 con planes de otro hotel", async () => {
      const sol = await loginAs(app, "direccion@hostalsol.test");
      const foreignPlan = await idByCode(sol, "/api/rate-plans", "FLEX");

      await owner.patch(`/api/rate-plans/${foreignPlan}`).send({ name: "Mío" }).expect(404);
      await owner.delete(`/api/rate-plans/${foreignPlan}`).expect(404);
    });
  });
});
