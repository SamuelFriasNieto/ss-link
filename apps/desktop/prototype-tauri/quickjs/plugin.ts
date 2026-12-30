// PROTOTIPO (#544). Cómo se compila el motor para QuickJS: lo de Node lo da node.ts, y el anfitrión libretro es el de Rust.
import type { BuildOptions, Plugin } from 'esbuild';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (file: string) => join(fileURLToPath(new URL('.', import.meta.url)), file);

export const quickjs: Plugin = {
  name: 'quickjs',
  setup(b) {
    b.onResolve({ filter: /^node:/ }, () => ({ path: at('node.ts') }));
    b.onResolve({ filter: /^koffi$/ }, () => ({ path: at('koffi.ts') }));
    b.onResolve({ filter: /^\.\/libretro$/ }, (a) => (/libretro-desktop.src$/.test(a.resolveDir) ? { path: at('libretro.ts') } : null));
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
