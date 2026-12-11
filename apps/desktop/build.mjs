// Empaqueta la app de escritorio con esbuild: proceso principal, motor, preload e interfaz.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contentSecurityPolicy } from './src/build/csp.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const common = { bundle: true, sourcemap: true, logLevel: 'warning', absWorkingDir: here };
mkdirSync(`${here}dist`, { recursive: true });

await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/engine/entry.ts'], outfile: 'dist/engine.js', platform: 'node', format: 'cjs', external: ['electron', 'koffi'] }),
  build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/renderer/main.tsx'], outfile: 'dist/renderer.js', platform: 'browser', format: 'iife', jsx: 'automatic' }),
]);
copyFileSync(`${here}src/renderer/style.css`, `${here}dist/style.css`);

// La CSP de la ventana deja conectar con el servidor de salas de rooms.json y con uno local (ADR 0013, 0014).
const rooms = JSON.parse(readFileSync(`${here}rooms.json`, 'utf8'));
const html = readFileSync(`${here}src/renderer/index.html`, 'utf8');
const CSP = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(")/;
if (!CSP.test(html)) throw new Error('index.html no tiene la CSP');
writeFileSync(`${here}dist/index.html`, html.replace(CSP, `$1${contentSecurityPolicy(rooms.url ?? '')}$2`));
