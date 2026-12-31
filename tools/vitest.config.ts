import { configDefaults, defineConfig } from 'vitest/config';

// Los tests de tools lanzan procesos (git, bash, tar) y en Windows cada uno tarda: con varios archivos a la vez, los
// 5 s de fábrica se quedan cortos (release/next.test.mjs pasaba de 6 s en la integración continua).
export default defineConfig({
  test: {
    testTimeout: 30_000,
    // Los build.sh de los núcleos son para Windows: con el bash 3.2 de macOS no leen su source.env (`source <(…)`).
    exclude: [...configDefaults.exclude, ...(process.platform === 'darwin' ? ['core/{azahar,melonds,mgba}/build.test.mjs'] : [])],
  },
});
