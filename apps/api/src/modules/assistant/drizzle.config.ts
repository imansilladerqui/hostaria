import { defineConfig } from "drizzle-kit";

// Paths are relative to apps/api, where drizzle-kit runs.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/assistant/schema.ts",
  out: "./src/modules/assistant/migrations",
  casing: "snake_case",
  schemaFilter: ["assistant"],
});
