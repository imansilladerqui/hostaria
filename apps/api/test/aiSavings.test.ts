import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { aiAnswers, aiMessages, aiUsage, dailyRates, reservations } from "../src/db/schema.js";
import { SimulatedAiClient } from "./simulators/aiSimulator.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

type ChatInput = Parameters<SimulatedAiClient["chat"]>[0] & {
  history: { text: string }[];
  runTool: (tool: string, input: unknown) => Promise<unknown>;
};

/** Apunta lo que recibe y, si se le pide, lee las reservas y repite lo que ve. */
class SpyAi extends SimulatedAiClient {
  seen: string[] = [];
  read: string | null = null;
  query = { from: todayIn("Europe/Madrid"), to: addDays(todayIn("Europe/Madrid"), 60) };

  override async chat(raw: Parameters<SimulatedAiClient["chat"]>[0]) {
    const input = raw as ChatInput;
    this.seen.push(JSON.stringify([input.text, input.history]));
    if (!this.read) return { reply: `Respuesta ${this.seen.length} a: ${input.text}`, calls: [] };
    const data = JSON.stringify(
      await input.runTool("read", {
        operation: this.read,
        query: this.query,
      }),
    );
    this.seen.push(data);
    return { reply: `Veo a ${data.match(/\[nombre_\d+\]/)?.[0] ?? "nadie"}`, calls: [] };
  }
}

describe("contestar sin la IA, reutilizar y proteger los datos", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;
  const ai = new SpyAi();
  const QUESTION = "¿Qué precio tiene la doble el sábado?";

  const ask = async (text: string, agent = owner) => {
    const response = await agent.post("/api/ai/chat").send({ text }).expect(201);
    return (response.body as { role: string; text: string }[]).at(-1)?.text ?? "";
  };
  /** Como si hubiera pasado una hora desde el último mensaje. */
  const pause = () =>
    db.update(aiMessages).set({ createdAt: sql`${aiMessages.createdAt} - interval '1 hour'` });

  beforeAll(async () => {
    app = await createTestApp(ai);
    ({ pool, db } = createTestDatabase());
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });
  beforeEach(async () => {
    ai.seen = [];
    ai.read = null;
    await resetDatabase(db);
    owner = await loginAs(app, "direccion@samplecolibri.test");
  });

  it("las preguntas de cada día y lo ajeno al hotel no llegan a la IA ni gastan", async () => {
    expect(await ask("¿Cómo va la ocupación esta noche?")).toMatch(/de 20 habitaciones ocupadas/);
    expect(await ask("¿Quién llega hoy?")).toMatch(/Llegadas de hoy|No llega nadie hoy/);
    expect(await ask("¿Quién sale mañana?")).toMatch(/Salidas de mañana|No sale nadie mañana/);
    expect(await ask("¿Hay reservas sin habitación?")).toMatch(/habitación/);
    expect(await ask("Cuéntame un chiste")).toMatch(/Solo puedo ayudarte con tu hotel/);
    expect(ai.seen).toEqual([]);
    expect(await db.select().from(aiUsage)).toEqual([]);
  });

  it("las cifras propias son las de la base", async () => {
    const { rows } = await db.execute<{ n: number }>(sql`select count(*)::int as n
      from reservations r join hotels h on h.id = r.hotel_id
      where h.name = 'sample_colibri' and r.status = 'confirmed' and r.room_id is null
        and r.check_in >= (now() at time zone h.timezone)::date`);
    const reply = await ask("¿Hay reservas sin habitación?");
    if (rows[0]?.n) expect(reply).toContain(`sin habitación: ${rows[0].n}`);
    else expect(reply).toMatch(/^No:/);
  });

  it("repite la respuesta mientras nada cambie, y solo dentro del hotel", async () => {
    const first = await ask(QUESTION);
    await pause();
    expect(await ask(QUESTION)).toBe(first);
    expect(ai.seen).toHaveLength(1);
    expect(await db.select().from(aiUsage)).toHaveLength(1);

    const other = await loginAs(app, "direccion@hostalsol.test");
    await ask(QUESTION, other);
    expect(ai.seen).toHaveLength(2);
  });

  it("si cambia un precio o una reserva, vuelve a preguntar", async () => {
    await ask(QUESTION);
    await pause();
    await db.update(dailyRates).set({ amountCents: 9_900, updatedAt: new Date(Date.now() + 1000) });
    await ask(QUESTION);
    expect(ai.seen).toHaveLength(2);
    await pause();
    await db.update(reservations).set({ updatedAt: new Date(Date.now() + 1000) });
    await ask(QUESTION);
    expect(ai.seen).toHaveLength(3);
  });

  it("no reutiliza en mitad de una conversación, ni lo caducado, ni lo que no vigila", async () => {
    await ask(QUESTION);
    await ask(QUESTION);
    expect(ai.seen).toHaveLength(2);
    await pause();
    await db.update(aiAnswers).set({ createdAt: new Date(Date.now() - 2 * 3_600_000) });
    await ask(QUESTION);
    expect(ai.seen).toHaveLength(3);

    await db.delete(aiAnswers);
    await pause();
    ai.read = "GET /api/invoices";
    await ask("¿Cuántas facturas hay este mes?");
    expect(await db.select().from(aiAnswers)).toEqual([]);
  });

  it("la IA recibe etiquetas y la persona ve los datos", async () => {
    await db.update(reservations).set({
      guestName: "Zoila Prueba",
      guestEmail: "zoila@prueba.es",
      notes: "Llama Zoila Prueba",
    });
    ai.read = "GET /api/reservations";
    const reply = await ask("Busca a Zoila Prueba, su móvil es 612 345 678");
    expect(reply).toBe("Veo a Zoila Prueba");
    expect(ai.seen.join()).toContain("[nombre_1]");
    expect(ai.seen.join()).not.toMatch(/Zoila|zoila|345 678/);
    // Lo que se guarda en la conversación es lo que escribió la persona.
    const saved = await db.select().from(aiMessages);
    expect(saved.some((message) => message.text.includes("612 345 678"))).toBe(true);
    // Y en la siguiente pregunta, el historial también va tapado.
    ai.seen = [];
    await ask("¿Y a qué hora llega?");
    expect(ai.seen.join()).not.toMatch(/Zoila|345 678/);
  });
});
