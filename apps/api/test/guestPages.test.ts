import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { guests, hotels } from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

describe("el registro de huéspedes, por páginas en el servidor", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let reception: TestAgent;
  let total: number;

  beforeAll(async () => {
    ({ pool, db } = createTestDatabase());
    await resetDatabase(db);
    app = await createTestApp();
    reception = await loginAs(app, "recepcion@samplecolibri.test");
    // Un hotel con 300 huéspedes en tres años: más que cualquier tope de búsqueda.
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    if (!hotel) throw new Error("sin hotel");
    await db.insert(guests).values(
      Array.from({ length: 300 }, (_, index) => ({
        hotelId: hotel.id,
        firstName: "Registro",
        lastName1: `Página ${String(index).padStart(3, "0")}`,
      })),
    );
    total = (await db.select().from(guests).where(eq(guests.hotelId, hotel.id))).length;
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it("cada página trae su tramo y el total; ninguno se repite ni se pierde", async () => {
    const seen = new Set<string>();
    const pages = Math.ceil(total / 100);
    for (let page = 1; page <= pages; page += 1) {
      const { body } = await reception.get(`/api/guests/page?page=${page}&size=100`).expect(200);
      expect(body.total).toBe(total);
      expect(body.guests).toHaveLength(page < pages ? 100 : total - 100 * (pages - 1));
      for (const guest of body.guests) seen.add(guest.id);
    }
    expect(seen.size).toBe(total);
  });

  it("«todos» los trae de una vez; la búsqueda cuenta solo lo que encuentra", async () => {
    const all = await reception.get("/api/guests/page?size=0").expect(200);
    expect(all.body.guests).toHaveLength(total);
    const found = await reception.get("/api/guests/page?q=pagina%2001&size=20").expect(200);
    expect(found.body.total).toBe(10);
    expect(found.body.guests).toHaveLength(10);
  });

  it("más allá de la última página: vacía, pero con el total", async () => {
    const { body } = await reception.get("/api/guests/page?page=99&size=20").expect(200);
    expect(body).toMatchObject({ guests: [], total });
  });

  it("solo los tamaños 20, 50, 100 y todos", async () => {
    await reception.get("/api/guests/page?size=7").expect(400);
  });
});
