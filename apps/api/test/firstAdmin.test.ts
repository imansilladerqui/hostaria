import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { databaseTarget } from "../src/config/cli.js";
import { platformAdmins, users } from "../src/db/schema.js";
import { createFirstAdmin } from "../src/platform/firstAdmin.js";
import { createTestDatabase, resetDatabase } from "./testApp.js";

const { pool, db } = createTestDatabase();
const admin = {
  email: "Jefa@Example.com",
  name: "Ana García",
  password: "tres-gatos-en-el-tejado",
};

describe("el primer admin", () => {
  beforeEach(async () => {
    await resetDatabase(db);
    await db.delete(platformAdmins);
    await db.delete(users);
  });
  afterAll(() => pool.end());

  it("crea la cuenta con la contraseña cifrada y el permiso", async () => {
    await expect(createFirstAdmin(db, admin)).resolves.toBe("jefa@example.com");
    const [user] = await db.select().from(users);
    expect(user?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(await db.select().from(platformAdmins)).toHaveLength(1);
  });

  it("solo crea uno, también si se lanza dos veces a la vez", async () => {
    const results = await Promise.allSettled([
      createFirstAdmin(db, admin),
      createFirstAdmin(db, { ...admin, email: "otra@example.com" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await db.select().from(platformAdmins)).toHaveLength(1);
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it("no da permisos a una cuenta que ya existe", async () => {
    await db.insert(users).values({ email: "jefa@example.com", name: "Otra", passwordHash: "x" });
    await expect(createFirstAdmin(db, admin)).rejects.toThrow("Ya hay una cuenta");
    expect(await db.select().from(platformAdmins)).toHaveLength(0);
  });

  it.each([
    "corta",
    "a".repeat(20),
    "jefa-jefa-12345678",
    "mi-hostaria-segura-99",
    "x".repeat(201),
  ])("rechaza la contraseña %s", async (password) => {
    await expect(createFirstAdmin(db, { ...admin, password })).rejects.toThrow(/ontraseña/);
  });
});

describe("la base de destino", () => {
  it("no enseña las credenciales", () => {
    expect(databaseTarget("postgres://u:secreto@localhost:5433/hostaria")).toEqual({
      local: true,
      label: "localhost:5433/hostaria",
    });
  });

  it("exige TLS comprobado fuera de esta máquina", () => {
    expect(databaseTarget("postgres://u:p@db.example.com/h?sslmode=require").local).toBe(false);
    for (const url of [
      "postgres://u:p@db.example.com/h",
      "postgres://u:p@db.example.com/h?sslmode=no-verify",
      "postgres://u:p@db.example.com/h?sslmode=require&sslmode=disable",
      "postgres://u:p@localhost/h?host=db.example.com",
      "postgres://u:p@db.example.com/h?sslmode=require&uselibpqcompat=true",
    ]) {
      expect(() => databaseTarget(url)).toThrow();
    }
  });
});
