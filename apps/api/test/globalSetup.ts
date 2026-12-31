import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";
import { runMigrations } from "../src/kernel/db/migrate.js";

// A real Postgres in Docker: a mock would miss SQL and concurrency errors.
let container: StartedPostgreSqlContainer | undefined;

export const setup = async (project: TestProject) => {
  container = await new PostgreSqlContainer("postgres:18-alpine").start();
  const url = container.getConnectionUri();
  await runMigrations(url);
  project.provide("databaseUrl", url);
};

export const teardown = async () => {
  await container?.stop();
};

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
