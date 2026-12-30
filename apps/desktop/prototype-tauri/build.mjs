// PROTOTIPO (#544). Deja la app de Electron con medidas en dist-electron/, la ventana para Tauri en dist-web/ y el motor en dist-sidecar/.
// Uso: node build.mjs [ruta de bun, para compilar el motor en un solo .exe]
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../build.mjs';
import { forQuickjs, quickjs } from './quickjs/plugin.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const at = (...p) => join(here, ...p);
const ws = dirname(createRequire(import.meta.url).resolve('ws/package.json'));
const common = { bundle: true, logLevel: 'warning', absWorkingDir: here, define: { __PRODUCT__: 'null' }, minifyWhitespace: true };
const node = { ...common, platform: 'node', format: 'cjs', external: ['electron', 'koffi'], alias: { ws } };

/** Para medir la 3DS sin un juego: un programa libre (.3dsx, con extensión .3ds) pasa por un cartucho desconocido. */
const homebrew = {
  name: 'homebrew',
  setup(b) {
    b.onLoad({ filter: /systems.3ds.src.index\.ts$/ }, ({ path }) => {
      const code = readFileSync(path, 'utf8');
      const changed = code.replace('if (!gameCode) return null;', "if (!gameCode) return { title: 'Programa de prueba', gameCode: 'TEST' };");
      if (changed === code) throw new Error('Ha cambiado readHeader de la 3DS');
      return { contents: changed, loader: 'ts' };
    });
  },
};
for (const d of ['dist-electron', 'dist-web', 'dist-sidecar', 'dist-quickjs']) rmSync(at(d), { recursive: true, force: true });
await buildApp({ outDir: at('dist-electron') });
{
  // Lo mismo que `homebrew`, en el proceso principal de Electron, que también mira la cabecera.
  const main = at('dist-electron/main.js');
  const code = readFileSync(main, 'utf8');
  const changed = code.replace('if (!gameCode) return null;', 'if (!gameCode) return { title: "Programa de prueba", gameCode: "TEST" };');
  if (changed === code) throw new Error('Ha cambiado readHeader de la 3DS en main.js');
  writeFileSync(main, changed);
}
cpSync(at('dist-electron'), at('dist-web'), { recursive: true });
await Promise.all([
  build({ ...node, entryPoints: ['electron-engine.ts'], plugins: [homebrew], outfile: at('dist-electron/engine.js') }),
  build({ ...node, entryPoints: ['sidecar.ts'], plugins: [homebrew], outfile: at('dist-sidecar/engine.cjs') }),
  build({ ...common, ...forQuickjs, entryPoints: ['quickjs/engine.ts'], plugins: [quickjs, homebrew], outfile: at('dist-quickjs/engine.js') }),
  build({
    ...common,
    ...forQuickjs,
    entryPoints: ['quickjs/main.ts'],
    plugins: [quickjs, homebrew],
    define: { ...common.define, __POSTHOG_KEY__: 'null', __dirname: '""' },
    outfile: at('dist-quickjs/main.js'),
  }),
  build({ ...common, platform: 'browser', entryPoints: ['shim.ts'], outfile: at('dist-web/shim.js') }),
  build({ ...common, platform: 'browser', entryPoints: ['pipe-worker.ts'], outfile: at('dist-web/pipe-worker.js') }),
  build({ ...common, platform: 'browser', entryPoints: ['measure.ts'], outfile: at('dist-web/measure.js') }),
]);
copyFileSync(at('dist-web/measure.js'), at('dist-electron/measure.js'));
writeFileSync(at('dist-electron/package.json'), JSON.stringify({ name: 'ss-link-prototipo', version: '0.0.0', main: 'main.js' }));
const page = (dir, scripts) => {
  const file = at(dir, 'index.html');
  writeFileSync(
    file,
    readFileSync(file, 'utf8').replace(
      '<script src="renderer.js">',
      `${scripts.map((s) => `<script src="${s}"></script>`).join('')}<script src="renderer.js">`,
    ),
  );
};
page('dist-electron', ['measure.js']);
{
  // Aquí la ventana la carga shim.ts, cuando ya sabe con quién habla.
  const file = at('dist-web/index.html');
  writeFileSync(file, readFileSync(file, 'utf8').replace('<script src="renderer.js">', '<script src="shim.js">'));
}
for (const f of ['main.js', 'engine.js', 'preload.js']) for (const x of ['', '.map']) rmSync(at('dist-web', f + x), { force: true });
for (const f of ['renderer.js.map', 'speakers.js.map']) rmSync(at('dist-web', f), { force: true });

// Electron, en desarrollo, busca los núcleos dos carpetas por encima de la app.
if (!existsSync(at('../cores'))) symlinkSync(at('../../../cores'), at('../cores'), 'junction');
mkdirSync(at('src-tauri/icons'), { recursive: true });
copyFileSync(at('../assets/icon.ico'), at('src-tauri/icons/icon.ico'));
// Solo para comparar: el motor en Bun va aparte, y al compilar la app hay que pasarle tauri.bun.conf.json (TAURI_CONFIG).
const bun = process.argv[2];
if (bun) {
  mkdirSync(at('src-tauri/binaries'), { recursive: true });
  execFileSync(
    bun,
    ['build', '--compile', '--minify', at('dist-sidecar/engine.cjs'), '--outfile', at('src-tauri/binaries/engine-x86_64-pc-windows-msvc.exe')],
    { stdio: 'inherit' },
  );
}
