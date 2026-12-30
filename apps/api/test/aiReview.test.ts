import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { aiReviews, aiUsage } from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

// Clave falsa: el simulador acepta cualquiera.

type Suggestion = {
  title: string;
  why: string;
  canConfirm: boolean;
  action: { id: string; status: string };
};

describe("la revisión de hostar.ia: la IA mira el hotel y propone mejoras", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;
  let reception: TestAgent;

  beforeAll(async () => {
    ({ pool, db } = createTestDatabase());
    await resetDatabase(db);
    app = await createTestApp();
    owner = await loginAs(app, "direccion@samplecolibri.test");
    reception = await loginAs(app, "recepcion@samplecolibri.test");
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  /** La revisión sigue tras contestar: se pregunta hasta que acaba, como hace la web. */
  const finished = async (agent: TestAgent) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { body } = await agent.get("/api/ai/review").expect(200);
      if (!body.running) return body;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("La revisión no termina");
  };
  const review = async (agent: TestAgent, force = false) => {
    const { body } = await agent.post("/api/ai/review").send({ force }).expect(200);
    expect(body.running).toBe(true);
    return finished(agent);
  };

  it("propone solo lo que se puede aplicar", async () => {
    expect((await owner.get("/api/ai/review").expect(200)).body).toEqual({
      review: null,
      due: true,
      running: false,
      failed: null,
    });
    const body = await review(reception, true);
    expect(body.due).toBe(false);
    const suggestions = body.review.suggestions as Suggestion[];
    // La de la reserva que no existe se descarta: solo queda la del precio.
    expect(suggestions.map((suggestion) => suggestion.title)).toEqual([
      expect.stringMatching(/^Subir .+ mañana$/),
    ]);
    expect(suggestions[0]?.action.status).toBe("proposed");
    // Recepción la ve, pero los precios los confirma dirección.
    expect(suggestions[0]).toMatchObject({ canConfirm: false });
    const forOwner = (await owner.get("/api/ai/review").expect(200)).body.review.suggestions;
    expect(forOwner[0]).toMatchObject({ canConfirm: true });
    expect(body.review.summary).toContain("margen");
  });

  it("no vuelve a gastar si nada cambió; con «Revisar ahora», sí", async () => {
    const before = await db.select().from(aiReviews);
    await reception.post("/api/ai/review").send({}).expect(200);
    expect(await db.select().from(aiReviews)).toHaveLength(before.length);
    await review(reception, true);
    expect(await db.select().from(aiReviews)).toHaveLength(before.length + 1);
  });

  it("lo descartado no se vuelve a proponer y queda en el historial", async () => {
    const first = (await owner.get("/api/ai/review").expect(200)).body.review
      .suggestions as Suggestion[];
    const action = first[0]?.action;
    if (!action) throw new Error("sin sugerencia");
    await owner.post(`/api/ai/actions/${action.id}/reject`).expect(200);

    // Como al día siguiente: las dos revisiones de hoy ya se gastaron.
    await db.delete(aiUsage);
    const next = await review(owner, true);
    expect(next.review.suggestions).toEqual([]);
    // Lo que sugirió una revisión y nadie decidió no ensucia el historial; lo descartado, sí.
    const history = (await owner.get("/api/ai/actions").expect(200)).body as { id: string }[];
    expect(history.map((item) => item.id)).toContain(action.id);
    const [last] = await db.select().from(aiReviews).where(eq(aiReviews.id, next.review.id));
    expect(last?.suggestions).toEqual([]);
  });

  it("limpieza no puede pedir revisiones", async () => {
    const cleaning = await loginAs(app, "limpieza@samplecolibri.test");
    await cleaning.get("/api/ai/review").expect(403);
  });
});
