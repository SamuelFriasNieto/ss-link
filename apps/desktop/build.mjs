// Empaqueta la app de escritorio con esbuild: proceso principal, motor, preload e interfaz.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const common = { bundle: true, sourcemap: true, logLevel: 'warning', absWorkingDir: here };
mkdirSync(`${here}dist`, { recursive: true });

await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/engine/entry.ts'], outfile: 'dist/engine.js', platform: 'node', format: 'cjs', external: ['electron', 'koffi'] }),
  build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/renderer/main.tsx'], outfile: 'dist/renderer.js', platform: 'browser', format: 'iife', jsx: 'automatic' }),
]);
for (const f of ['index.html', 'style.css']) copyFileSync(`${here}src/renderer/${f}`, `${here}dist/${f}`);
