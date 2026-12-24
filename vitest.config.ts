import { defineConfig } from "vitest/config";

export default defineConfig({
  // Varias recorren miles de expedientes y corren a la vez: 5 s no alcanzan en un equipo ocupado.
  test: { include: ["src/**/*.test.ts", "evals/**/*.test.ts"], testTimeout: 30_000 },
});
