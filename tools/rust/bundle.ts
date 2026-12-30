// Una herramienta en un solo archivo que entiende QuickJS.
import { build, type Plugin } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { forQuickjs, quickjs } from '../../apps/desktop/prototype-tauri/quickjs/plugin';

const slashes = (p: string) => p.replaceAll('\\', '/');

/** Cada archivo con su `__dirname`, su `__filename` y si es el que se ha lanzado, como en Node. */
const places = (entry: string): Plugin => ({
  name: 'places',
  setup(b) {
    b.onResolve({ filter: /^vitest$/ }, () => ({ path: join(__dirname, 'vitest.ts') })); // un archivo de tests se lanza como una herramienta más
    b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
      if (/[\\/]node_modules[\\/]/.test(path)) return null;
      const code = readFileSync(path, 'utf8');
      if (!/__dirname|__filename|require\.main/.test(code)) return null;
      // En la misma línea, para no mover las demás.
      const names = `const __filename = ${JSON.stringify(slashes(path))}, __dirname = ${JSON.stringify(slashes(dirname(path)))};`;
      return { loader: 'ts', contents: names + code.replaceAll('require.main === module', String(resolve(path) === resolve(entry))) };
    });
  },
});

export async function bundle(entry: string): Promise<Uint8Array> {
  const out = await build({
    ...forQuickjs,
    minify: false,
    write: false,
    logLevel: 'error',
    define: { __PRODUCT__: 'null' },
    stdin: {
      contents: `import ${JSON.stringify(slashes(join(__dirname, 'program.ts')))};\nimport ${JSON.stringify(slashes(resolve(entry)))};`,
      resolveDir: __dirname,
      loader: 'ts',
    },
    plugins: [places(entry), quickjs],
    banner: { js: 'try{' },
    footer: { js: '}catch(e){globalThis.__crash(e)}' },
  });
  return out.outputFiles[0].contents;
}
