import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

/**
 * Vitest compila con esbuild, que no emite los metadatos de los decoradores que Nest
 * necesita para la inyección de dependencias. SWC sí, por eso este plugin.
 */
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: {
    globalSetup: ["./test/globalSetup.ts"],
    setupFiles: ["./test/setup.ts"],
    // Los tests de integración comparten una base de datos: uno detrás de otro.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 120_000,
    /**
     * Umbral mínimo, no objetivo: CI falla si la cobertura baja de aquí. Fuera quedan los
     * puntos de entrada (main, migrate), que solo arrancan cosas y se prueban al desplegar.
     */
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/main.ts", "src/db/migrate.ts"],
      reporter: ["text-summary", "html"],
      thresholds: { lines: 85, functions: 85, branches: 70, statements: 85 },
    },
  },
});
