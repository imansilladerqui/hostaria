import { defineConfig } from "drizzle-kit";

// Paths are relative to apps/api, where drizzle-kit runs.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/hotels/schema.ts",
  out: "./src/modules/hotels/migrations",
  casing: "snake_case",
  schemaFilter: ["hotels"],
});
