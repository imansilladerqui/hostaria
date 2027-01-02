import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Apart from the tests: evals call the real model and cost money, so nothing runs them by itself.
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: {
    include: ["evals/**/*.eval.ts"],
    globalSetup: ["./test/globalSetup.ts"],
    fileParallelism: false,
    hookTimeout: 120_000,
  },
});
