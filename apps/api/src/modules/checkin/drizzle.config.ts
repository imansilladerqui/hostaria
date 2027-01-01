import { defineConfig } from "drizzle-kit";

// Paths are relative to apps/api, where drizzle-kit runs.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/checkin/schema.ts",
  out: "./src/modules/checkin/migrations",
  casing: "snake_case",
  schemaFilter: ["checkin"],
});
