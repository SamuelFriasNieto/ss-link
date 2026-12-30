// Pasa los tests del motor de Electron por el de Rust: los mismos archivos, compilados para QuickJS (quickjs/vitest.ts). Los del
// emulador y el disco, los del anfitrión del motor y los de toda la lógica que corre dentro: consolas, familias, juegos y funcionalidades.
// Uso: node pruebas.mjs [--motor=<motor.exe>] [--solo=<parte de la ruta>] [--todo, con lo que dice cada uno]
// El motor, antes: en src-tauri, cargo build --profile pruebas --no-default-features --bin motor
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forQuickjs, quickjs } from './quickjs/plugin.ts';

const at = (...p) => join(fileURLToPath(new URL('.', import.meta.url)), ...p);
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const motor = option('motor') ?? join(process.env.CARGO_TARGET_DIR ?? at('src-tauri/target'), 'pruebas', process.platform === 'win32' ? 'motor.exe' : 'motor');
if (!existsSync(motor)) throw new Error(`Falta el motor compilado: ${motor}`);

const KOFFI = 'prueba la unión con koffi; lo mismo, en Rust, está en src-tauri/src/core.rs';
const GL = 'el motor de Rust aún no dibuja a más resolución';
/** Los que no se pasan, y por qué. */
const OUT = {
  'audio-video-enable.test.ts': KOFFI,
  'core-options.test.ts': KOFFI,
  'memory-map.test.ts': KOFFI,
  'native-copy.test.ts': KOFFI,
  'hd.test.ts': GL,
  'hd-save.test.ts': GL,
  'hd-fallback.test.ts': GL,
  'azahar.test.ts': 'necesita un programa de 3DS (SSLINK_3DS_PROGRAM); recorrido-3ds.mjs lo mira con un juego',
  'libretro.electron.test.ts': 'es del propio Electron',
  'cpu-placement.test.ts': 'abre otros procesos',
  'stack.test.ts': 'los mapas del código los lee Node; esta app aún no envía errores',
  'one-code.test.ts': 'mira el código fuente con el compilador de TypeScript, no el motor',
  'core-clock.test.ts': 'cambia la zona horaria de Node; la cuenta es la misma, y con el núcleo la mira clock-hour.test.ts',
};
/** Y los tests sueltos. */
const SKIPPED = {
  'el número de tabla es de 16 bits, y solo hay enjambre en los mapas donde puede haberlo, sin decir si es hoy':
    'el doble hace push(...) con más de 65535 valores, que QuickJS no admite; el motor nunca pasa tantos',
};
const PACKAGES = at('../../../packages');
const inside = (layer) =>
  readdirSync(join(PACKAGES, layer), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(PACKAGES, layer, d.name));
const FROM = [
  at('../test/engine'),
  at('../test/main'),
  ...['adapters/libretro-desktop', 'adapters/storage-fs', 'core'].map((p) => join(PACKAGES, p)),
  ...['systems', 'families', 'engines', 'features'].flatMap(inside),
];
/** Los archivos, con su ruta entera. */
const files = FROM.flatMap((from) => readdirSync(from, { recursive: true }).map((f) => join(from, f).replace(/\\/g, '/'))).filter(
  (f) => f.endsWith('.test.ts') && !/\/(ui|node_modules)\//.test(f),
);
const only = option('solo');
const chosen = files.filter((f) => !OUT[basename(f)] && (!only || f.includes(only)));

if (!chosen.length) throw new Error(`Ningún archivo de tests lleva «${only}» en su ruta`);
/** Lo que ve el motor aquí es un intérprete: a unos dobles de la 3DS, que escriben megas byte a byte, les cuesta. Se reparten. */
const PARTS = Object.entries({
  'pokemon-gen6/src/story/story.test.ts': 4,
  'pokemon-gen6/src/overworld/overworld.test.ts': 6,
  'pokemon-gen6/src/duo-battle/duel.test.ts': 6,
  'pokemon-gen6/src/exp/exp.test.ts': 2,
  'engine/host-speed.test.ts': 2,
});
/** Primero los repartidos: son los que más tardan. */
const waiting = chosen
  .map((file) => ({ file, parts: PARTS.find(([f]) => file.endsWith(f))?.[1] ?? 1 }))
  .sort((a, b) => b.parts - a.parts)
  .flatMap(({ file, parts }) => Array.from({ length: parts }, (_, part) => ({ file, part, parts })));

const work = mkdtempSync(join(tmpdir(), 'ss-pruebas-'));
const total = { bien: 0, mal: 0, saltados: 0 };
/** Un proceso por archivo: el núcleo solo carga una ROM (ADR 0005). */
async function run({ file, part, parts }) {
  const name = file.replace(/^.*\/(?:packages|apps)\//, '').replace(/\/(src|test)(?=\/)/g, '') + (parts > 1 ? ` ${part + 1}/${parts}` : '');
  const js = join(work, `${name.replace(/\W/g, '_')}.js`);
  const from = performance.now();
  let failure = '';
  await build({
    ...forQuickjs,
    minify: false, // para leer dónde falla
    absWorkingDir: at('.'),
    outfile: js,
    plugins: [quickjs],
    alias: { vitest: at('quickjs/vitest.ts') },
    define: { __PRODUCT__: 'null', __PART__: JSON.stringify([part, parts]), __SKIPPED__: JSON.stringify(SKIPPED), __dirname: JSON.stringify(dirname(file)) },
    stdin: { contents: `import './quickjs/globals'; import ${JSON.stringify(file)};`, resolveDir: at('.'), loader: 'ts' },
  }).catch((err) => (failure = String(err)));
  // Desde la carpeta de su paquete, como Vitest.
  const p = spawn(motor, [], {
    cwd: file.split(/\/(?:src|test)\//)[0],
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, SS_JS: js, SS_ROM: '-', SS_DATA: `${js}-datos`, SS_CORES: '-' },
  });
  let log = failure;
  p.stderr.on('data', (d) => (log += d));
  const slow = setTimeout(() => p.kill(), 60_000);
  const code = await new Promise((r) => p.once('close', r));
  clearTimeout(slow);
  const result = /^RESULTADO (.*)$/m.exec(log);
  const count = result ? JSON.parse(result[1]) : { bien: 0, mal: 1, saltados: 0 };
  const empty = count.bien + count.mal + count.saltados === 0;
  if (empty) count.mal = 1; // un archivo del que no se ha visto ningún test no está pasado
  for (const k of Object.keys(total)) total[k] += count[k];
  console.log(
    `${count.mal ? 'MAL ' : 'bien'} ${name.padEnd(60)} ${count.bien} bien, ${count.mal} mal, ${count.saltados} saltados  ${((performance.now() - from) / 1000).toFixed(1)} s`,
  );
  if (!result || empty) console.log(`     se ha parado (${code}): ${log.slice(-1500)}`);
  else if (count.mal)
    console.log(
      [...log.matchAll(/^MAL .*(?:\n +.*)*/gm)]
        .map((m) => m[0])
        .join('\n')
        .slice(0, 5000),
    );
  for (const [, skipped] of log.matchAll(/^--- (.* {2}\(.*\))$/gm)) console.log(`     no se pasa: ${skipped}`);
  if (process.argv.includes('--todo')) console.log(log);
}
await Promise.all(
  Array.from({ length: Math.max(2, availableParallelism() - 2) }, async () => {
    for (let f; (f = waiting.shift());) await run(f);
  }),
);
rmSync(work, { recursive: true, force: true });
if (!only) for (const [name, why] of Object.entries(OUT)) console.log(`---  ${name.padEnd(32)} ${why}`);
console.log(`${total.bien} bien, ${total.mal} mal, ${total.saltados} saltados`);
process.exit(total.mal ? 1 : 0);
