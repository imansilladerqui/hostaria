import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Calls the real model and costs money: run by hand only.
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: {
    include: ["evals/**/*.bench.ts"],
    globalSetup: ["./test/globalSetup.ts"],
    fileParallelism: false,
    hookTimeout: 120_000,
  },
});
