import { defineConfig } from "drizzle-kit";

// Paths are relative to apps/api, where drizzle-kit runs.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/activity/schema.ts",
  out: "./src/modules/activity/migrations",
  casing: "snake_case",
  schemaFilter: ["activity"],
});
