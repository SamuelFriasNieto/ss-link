import { defineConfig } from 'vitest/config';

export default defineConfig({
  // varios construyen la página entera, y con el equipo cargado (otro worktree comprobando a la vez) pasan de los 5 s de serie
  test: { include: ['test/**/*.test.{ts,mjs}'], testTimeout: 20_000, hookTimeout: 20_000 },
});
