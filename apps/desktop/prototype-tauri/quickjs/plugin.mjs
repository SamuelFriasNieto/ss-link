// Para llevar a QuickJS lo que corre en Node: lo de Node lo da node.ts, y el anfitrión libretro y la zona horaria son los de Rust.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const own = (name) => join(fileURLToPath(new URL('.', import.meta.url)), name);
const ADAPTER = /libretro-desktop.src$/;
export const quickjs = {
  name: 'quickjs',
  setup(b) {
    b.onResolve({ filter: /^node:/ }, () => ({ path: own('node.ts') }));
    b.onResolve({ filter: /^electron$/ }, () => ({ path: own('electron.ts') }));
    b.onResolve({ filter: /^koffi$/ }, () => ({ path: own('koffi.ts') }));
    b.onResolve({ filter: /^\.\/(libretro|core-clock)$/ }, (a) => (ADAPTER.test(a.resolveDir) ? { path: own(`${a.path.slice(2)}.ts`) } : null));
  },
};
/** Las opciones de esbuild para QuickJS. */
export const FOR_QUICKJS = { bundle: true, logLevel: 'warning', platform: 'neutral', format: 'iife', target: 'es2022', mainFields: ['module', 'main'], keepNames: true };
