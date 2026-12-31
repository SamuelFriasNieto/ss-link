// PROTOTIPO (#544). Cómo se compila para QuickJS lo que corre en Node: lo de Node lo da node.ts; lo de Electron, electron.ts; y el
// anfitrión libretro, OpenGL y la zona horaria de los núcleos son los de Rust.
import type { BuildOptions, Plugin } from 'esbuild';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (file: string) => join(fileURLToPath(new URL('.', import.meta.url)), file);

export const quickjs: Plugin = {
  name: 'quickjs',
  setup(b) {
    b.onResolve({ filter: /^node:/ }, () => ({ path: at('node.ts') }));
    b.onResolve({ filter: /^electron$/ }, () => ({ path: at('electron.ts') }));
    b.onResolve({ filter: /^koffi$/ }, () => ({ path: at('koffi.ts') }));
    b.onResolve({ filter: /^\.\/(libretro|core-clock)$/ }, (a) => (/libretro-desktop.src$/.test(a.resolveDir) ? { path: at(`${a.path.slice(2)}.ts`) } : null));
    b.onResolve({ filter: /^\.\/hidden-gl$/ }, () => ({ path: at('hidden-gl.ts') }));
  },
};

export const forQuickjs = {
  bundle: true,
  platform: 'neutral',
  format: 'iife',
  target: 'es2022',
  mainFields: ['module', 'main'],
  minify: true,
  keepNames: true,
} satisfies BuildOptions;
