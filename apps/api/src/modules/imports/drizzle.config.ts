import { defineConfig } from "drizzle-kit";

// Paths are relative to apps/api, where drizzle-kit runs.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/imports/schema.ts",
  out: "./src/modules/imports/migrations",
  casing: "snake_case",
  schemaFilter: ["imports"],
});
