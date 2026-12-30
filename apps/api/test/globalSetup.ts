import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import type { TestProject } from "vitest/node";
import { runMigrations } from "../src/db/migrate.js";

/**
 * Antes de todos los tests: arranca un Postgres de verdad en Docker (Testcontainers)
 * y le aplica las migraciones. Los mocks de base de datos no detectan errores de SQL
 * ni de concurrencia; una base real sí.
 */
let container: StartedPostgreSqlContainer | undefined;
let redis: StartedTestContainer | undefined;

export const setup = async (project: TestProject) => {
  // Redis de verdad para la cola de partes: así se prueban los reintentos de BullMQ.
  [container, redis] = await Promise.all([
    new PostgreSqlContainer("postgres:18-alpine").start(),
    new GenericContainer("redis:8-alpine").withExposedPorts(6379).start(),
  ]);
  const url = container.getConnectionUri();
  await runMigrations(url);
  project.provide("databaseUrl", url);
  project.provide("redisUrl", `redis://${redis.getHost()}:${redis.getMappedPort(6379)}`);
};

export const teardown = async () => {
  await Promise.all([container?.stop(), redis?.stop()]);
};

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    redisUrl: string;
  }
}
