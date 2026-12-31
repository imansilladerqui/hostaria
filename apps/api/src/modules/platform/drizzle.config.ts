import { defineConfig } from "drizzle-kit";

// Paths are relative to apps/api, where drizzle-kit runs.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/platform/schema.ts",
  out: "./src/modules/platform/migrations",
  casing: "snake_case",
  schemaFilter: ["platform"],
});
