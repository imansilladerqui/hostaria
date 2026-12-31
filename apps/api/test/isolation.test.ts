import type { INestApplication } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/kernel/db/client.js";
import { DB } from "../src/kernel/db/tokens.js";
import { hotels, members } from "../src/modules/hotels/schema.js";
import { HotelsDb, type Scope } from "../src/modules/hotels/scope.js";
import { resetData, startApp } from "./harness.js";

/** What the database itself lets through, with queries that filter nothing on purpose. */
let app: INestApplication;
let scope: HotelsDb;
let sea: string;
let hill: string;
const ann = "00000000-0000-4000-8000-000000000001";

beforeAll(async () => {
  app = await startApp();
  scope = app.get(HotelsDb, { strict: false });
});
afterAll(() => app.close());

beforeEach(async () => {
  await resetData(app);
  const db = app.get<Database>(DB);
  const base = { city: "Sitges", timezone: "Europe/Madrid", currency: "EUR" };
  const rows = await db
    .insert(hotels)
    .values([
      { ...base, name: "Sea" },
      { ...base, name: "Hill" },
    ])
    .returning();
  [sea = "", hill = ""] = rows.map((row) => row.id);
  await db.insert(members).values({ hotelId: sea, userId: ann, role: "manager" });
});

const names = (within: Scope) =>
  scope.run(within, async (tx) =>
    (await tx.select().from(hotels).orderBy(hotels.name)).map((hotel) => hotel.name),
  );

describe("the database keeps hotels apart", () => {
  it("shows only the hotel of the scope, or the hotels of the person", async () => {
    expect(await names({ hotelId: hill })).toEqual(["Hill"]);
    expect(await names({ userId: ann })).toEqual(["Sea"]);
    expect(await names({ all: true })).toEqual(["Hill", "Sea"]);
    const team = await scope.run({ hotelId: hill }, (tx) => tx.select().from(members));
    expect(team).toEqual([]);
  });

  it("cannot change or add to another hotel", async () => {
    await scope.run({ hotelId: hill }, (tx) => tx.update(hotels).set({ city: "Vic" }));
    await scope.run({ userId: ann }, (tx) => tx.delete(hotels));
    const rows = await app.get<Database>(DB).select().from(hotels).orderBy(hotels.name);
    expect(rows.map((row) => [row.name, row.city])).toEqual([
      ["Hill", "Vic"],
      ["Sea", "Sitges"],
    ]);
    await expect(
      scope.run({ hotelId: hill }, (tx) =>
        tx.insert(members).values({ hotelId: sea, userId: ann, role: "reception" }),
      ),
    ).rejects.toThrow();
  });

  it("shows nothing when nobody said which hotel, even after an earlier scope", async () => {
    const db = app.get<Database>(DB);
    await names({ hotelId: sea });
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql`set local role hostaria_hotels`);
      return tx.select().from(hotels).where(eq(hotels.id, sea));
    });
    expect(rows).toEqual([]);
  });

  it("gives a longer transaction back what it had, also around another scope", async () => {
    const seen = await scope.run({ hotelId: hill }, async (tx) => {
      await scope.run({ all: true }, async () => undefined, tx);
      return (await tx.select().from(hotels)).map((hotel) => hotel.name);
    });
    expect(seen).toEqual(["Hill"]);
  });

  it("covers every table of the module, so a new one cannot be forgotten", async () => {
    const open = await app.get<Database>(DB).execute(sql`
      select relname from pg_class
      where relnamespace = 'hotels'::regnamespace and relkind = 'r'
        and (not relrowsecurity
          or not has_table_privilege('hostaria_hotels', oid, 'select'))`);
    expect(open.rows).toEqual([]);
  });
});
