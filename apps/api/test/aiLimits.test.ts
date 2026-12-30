import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { recordUsage } from "../src/ai/aiMeter.js";
import type { Database } from "../src/db/client.js";
import { aiUsage, hotels, platformSettings } from "../src/db/schema.js";
import { SimulatedAiClient } from "./simulators/aiSimulator.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

/** El simulador de siempre, que además gasta (1.000 tokens = 100 millonésimas) o falla. */
class SpendingAi extends SimulatedAiClient {
  mode: "ok" | "fail" | "fail_after_spending" = "ok";

  override async chat(input: Parameters<SimulatedAiClient["chat"]>[0]) {
    if (this.mode === "fail") throw new Error("sin red");
    recordUsage({ input_tokens: 1_000, output_tokens: 0 });
    if (this.mode === "fail_after_spending") throw new Error("a medias");
    return super.chat(input);
  }
}

describe("los límites de la IA incluida", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;
  let reception: TestAgent;
  let hotelId: string;
  const ai = new SpendingAi();

  const limits = (values: Partial<typeof platformSettings.$inferInsert>) =>
    db.update(platformSettings).set(values).where(eq(platformSettings.id, 1));
  const ask = (agent: TestAgent) => agent.post("/api/ai/chat").send({ text: "¿Cómo va hoy?" });
  const rows = () => db.select().from(aiUsage).where(eq(aiUsage.hotelId, hotelId));

  beforeAll(async () => {
    app = await createTestApp(ai);
    ({ pool, db } = createTestDatabase());
  });
  afterAll(async () => {
    await limits({ aiMonthlyCents: 300, aiDailyQuestions: 40, aiDailyReviews: 2 });
    await app.close();
    await pool.end();
  });
  beforeEach(async () => {
    ai.mode = "ok";
    await resetDatabase(db);
    await limits({ aiMonthlyCents: 300, aiDailyQuestions: 40, aiDailyReviews: 2 });
    owner = await loginAs(app, "direccion@samplecolibri.test");
    reception = await loginAs(app, "recepcion@samplecolibri.test");
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    hotelId = hotel?.id ?? "";
  });

  it("apunta lo que costó cada pregunta y a quién", async () => {
    await ask(owner).expect(201);
    expect(await rows()).toMatchObject([{ kind: "chat", costMicros: 100 }]);
  });

  it("las preguntas al día son por persona, aunque lleguen a la vez", async () => {
    await limits({ aiDailyQuestions: 2 });
    const answers = await Promise.all([ask(owner), ask(owner), ask(owner), ask(owner)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 201, 429, 429]);
    const refused = answers.find((answer) => answer.status === 429);
    expect(refused?.body).toMatchObject({ code: "aiDailyLimit", max: 2 });
    // Otra persona del mismo hotel tiene las suyas.
    await ask(reception).expect(201);
  });

  it("al llegar al gasto del mes para la IA de ese hotel; lo de otros meses no cuenta", async () => {
    const old = new Date(Date.now() - 40 * 24 * 3_600_000);
    await db
      .insert(aiUsage)
      .values({ hotelId, kind: "chat", costMicros: 9_000_000, createdAt: old });
    await ask(owner).expect(201);
    await db.insert(aiUsage).values({ hotelId, kind: "review", costMicros: 3_000_000 });
    expect((await ask(reception).expect(429)).body.code).toBe("aiMonthlyLimit");
    // Revisar también para, y la automática ni lo intenta.
    const refused = await owner.post("/api/ai/review").send({ force: true }).expect(429);
    expect(refused.body.code).toBe("aiMonthlyLimit");
    expect((await owner.get("/api/ai/review").expect(200)).body.due).toBe(false);
  });

  it("las revisiones: la automática deja una libre al día para quien la pida", async () => {
    expect((await owner.get("/api/ai/review").expect(200)).body.due).toBe(true);
    await db.insert(aiUsage).values({ hotelId, kind: "review", costMicros: 10 });
    expect((await owner.get("/api/ai/review").expect(200)).body.due).toBe(false);
    await owner.post("/api/ai/review").send({ force: true }).expect(200);
    await expect
      .poll(async () => (await owner.get("/api/ai/review")).body.running, { timeout: 5_000 })
      .toBe(false);
    const refused = await owner.post("/api/ai/review").send({ force: true }).expect(429);
    expect(refused.body).toMatchObject({ code: "aiReviewLimit", max: 2 });
  });

  it("si la IA falla sin gastar no cuenta; si gastó, el gasto queda apuntado", async () => {
    ai.mode = "fail";
    await ask(owner).expect(502);
    expect(await rows()).toEqual([]);
    ai.mode = "fail_after_spending";
    await ask(owner).expect(502);
    expect(await rows()).toMatchObject([{ costMicros: 100 }]);
  });
});
