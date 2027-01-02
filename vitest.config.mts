import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "apps/api",
      "apps/web",
      "packages/design-system",
      { test: { name: "cli", include: ["apps/cli/test/**/*.test.ts"], environment: "node" } },
      { test: { name: "scripts", include: [".github/scripts/*.test.mjs"] } },
    ],
    coverage: {
      include: [
        "apps/{api,cli}/src/**/*.ts",
        "apps/web/{app,modules,lib}/**/*.{ts,tsx}",
        "apps/web/proxy.ts",
      ],
      // Entry points only start a process: the code they call is measured.
      exclude: [
        "**/migrations/**",
        "**/drizzle.config.ts",
        "**/*.d.ts",
        "**/main.ts",
        "apps/api/src/**/{migrate,createAdmin,resetSecondFactor}.ts",
      ],
      reporter: ["text", "text-summary", "json-summary"],
      // the PR report needs the numbers most when a test fails
      reportOnFailure: true,
      thresholds: { statements: 90, branches: 85, functions: 90, lines: 90 },
    },
  },
});
