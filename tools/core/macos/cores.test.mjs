import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { CORES } from '../pinned-core.mjs';
import { ensureMacosCore, MACOS_CORES, OLDEST_MACOS, recipeHash } from './cores.mjs';

const LIBRARY = 'nucleo_libretro.dylib';
const LICENSE = 'nucleo-LICENSE.txt';
/** Lo de su carpeta, lo común a los tres y lo que comparte con el de Windows, que está en la suya. */
const RECIPE = ['build.sh', 'más.env', 'patches/b.patch', '../common.sh', '../../nucleo/source.env', '../../nucleo/patches/a.patch'];

let tmp;
beforeEach(() => (tmp = mkdtempSync(join(tmpdir(), 'sslink-macos-core-'))));
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** Un núcleo con su receta, en carpetas como las de tools/core. */
function recipe() {
  const dir = join(tmp, 'recetas', 'macos', 'nucleo');
  for (const name of RECIPE) write(join(dir, name), name);
  return { name: 'Núcleo', version: '1.0.0', dir, files: [LIBRARY, LICENSE] };
}

/** Un compilador de mentira. Deja lo suyo donde build.sh: en `pkg`, dentro de la carpeta de trabajo. */
function compiler(files = { [LIBRARY]: 'núcleo bueno', [LICENSE]: 'GPLv3' }) {
  const works = [];
  const build = async (_core, work) => {
    works.push({ work, existed: existsSync(work) });
    for (const [name, text] of Object.entries(files)) write(join(work, 'pkg', name), text);
  };
  return { works, build };
}

const cores = () => join(tmp, 'cores');
const installed = () => readFileSync(join(cores(), LIBRARY), 'utf8');

test('sin núcleo, lo compila y lo deja con su licencia y su ficha, sin restos', async () => {
  const { works, build } = compiler();
  expect(await ensureMacosCore({ dir: cores(), core: recipe(), build })).toBe('installed');
  expect(installed()).toBe('núcleo bueno');
  expect(readdirSync(cores()).sort()).toEqual([LICENSE, LIBRARY, `${LIBRARY}.json`]);
  expect(works.map(({ work }) => existsSync(work))).toEqual([false]);
});

test('compila en una carpeta que aún no existe, que es como la quiere build.sh, y fuera de cores/', async () => {
  const { works, build } = compiler();
  await ensureMacosCore({ dir: cores(), core: recipe(), build });
  expect(works[0].existed).toBe(false);
  expect(works[0].work.startsWith(tmp)).toBe(false);
});

test.runIf(process.platform === 'darwin')('compila en /tmp: la ruta se queda en el núcleo, y la carpeta temporal de la cuenta dice de quién es', async () => {
  const { works, build } = compiler();
  await ensureMacosCore({ dir: cores(), core: recipe(), build });
  expect(works[0].work).toMatch(/^\/tmp\/[^/]+\/core$/);
});

test('si ya está y nada ha cambiado, no compila', async () => {
  const core = recipe();
  await ensureMacosCore({ dir: cores(), core, build: compiler().build });
  const { works, build } = compiler();
  expect(await ensureMacosCore({ dir: cores(), core, build })).toBe('present');
  expect(works).toEqual([]);
});

test('si cambia la receta, lo compila otra vez y sustituye al de antes', async () => {
  const core = recipe();
  await ensureMacosCore({ dir: cores(), core, build: compiler().build });
  writeFileSync(join(core.dir, '..', '..', 'nucleo', 'patches', 'a.patch'), 'otro parche');
  const { build } = compiler({ [LIBRARY]: 'núcleo nuevo', [LICENSE]: 'GPLv3' });
  expect(await ensureMacosCore({ dir: cores(), core, build })).toBe('installed');
  expect(installed()).toBe('núcleo nuevo');
});

test('la huella de la receta cambia con todo lo que decide el resultado, y con nada más', () => {
  const core = recipe();
  const hash = recipeHash(core, 'arm64');
  for (const name of RECIPE) {
    writeFileSync(join(core.dir, name), 'otra cosa');
    expect(recipeHash(core, 'arm64'), name).not.toBe(hash);
    writeFileSync(join(core.dir, name), name);
  }
  expect(recipeHash(core, 'x64')).not.toBe(hash);
  write(join(core.dir, '..', '..', 'nucleo', 'build.sh'), 'el de Windows');
  write(join(core.dir, '..', '..', 'nucleo', 'LEEME.md'), 'cómo va');
  write(join(core.dir, '.DS_Store'), 'lo deja el Finder al abrir la carpeta');
  expect(recipeHash(core, 'arm64')).toBe(hash);
  write(join(core.dir, 'patches', 'c.patch'), 'uno más');
  expect(recipeHash(core, 'arm64')).not.toBe(hash);
});

test('un núcleo que no es el que se compiló, o sin una ficha que lo diga, no se da por bueno', async () => {
  const core = recipe();
  const spoil = [
    () => writeFileSync(join(cores(), LIBRARY), 'uno copiado a mano'),
    () => rmSync(join(cores(), LICENSE)),
    () => rmSync(join(cores(), `${LIBRARY}.json`)),
    () => writeFileSync(join(cores(), `${LIBRARY}.json`), '{ a medias'),
  ];
  await ensureMacosCore({ dir: cores(), core, build: compiler().build });
  for (const damage of spoil) {
    damage();
    expect(await ensureMacosCore({ dir: cores(), core, build: compiler().build }), String(damage)).toBe('installed');
    expect(installed()).toBe('núcleo bueno');
  }
});

test('la app pide el mismo macOS que sus núcleos, y es el que dice el README', () => {
  const text = (path) => readFileSync(join(__dirname, '..', '..', '..', path), 'utf8');
  expect(text('apps/desktop/scripts/installer-macos.mjs')).toContain('LSMinimumSystemVersion: OLDEST_MACOS');
  expect(text('README.md')).toContain(`It needs macOS ${OLDEST_MACOS} or later.`);
});

test('si la compilación falla, lo que había sigue como estaba y no quedan restos', async () => {
  mkdirSync(cores());
  writeFileSync(join(cores(), LIBRARY), 'el de antes');
  const { works, build } = compiler();
  const fails = async (core, work) => {
    await build(core, work);
    throw new Error('no compila');
  };
  await expect(ensureMacosCore({ dir: cores(), core: recipe(), build: fails })).rejects.toThrow(/no compila/);
  expect(installed()).toBe('el de antes');
  expect(readdirSync(cores())).toEqual([LIBRARY]);
  expect(existsSync(works[0].work)).toBe(false);
});

// Ctrl+C (INT), un segundo Ctrl+C, que pnpm manda como TERM, y cerrar la ventana del terminal (HUP). En Windows no se le pueden
// mandar a otro proceso, y allí esto no compila nada.
test.runIf(process.platform === 'darwin').each(['INT', 'TERM', 'HUP'])('con la señal %s a media compilación, tampoco quedan restos', (signal) => {
  const { dir, files } = recipe();
  const script = `
    import { execFileSync } from 'node:child_process';
    import { mkdirSync } from 'node:fs';
    import { ensureMacosCore } from ${JSON.stringify(pathToFileURL(join(__dirname, 'cores.mjs')).href)};
    const build = async (core, work) => {
      mkdirSync(work);
      console.log(work);
      execFileSync('sh', ['-c', 'kill -${signal} $PPID $$; sleep 5']); // les llega a los dos
    };
    await ensureMacosCore({ dir: ${JSON.stringify(cores())}, core: ${JSON.stringify({ name: 'Núcleo', dir, files })}, build });
  `;
  const { status, stdout } = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  expect(stdout).toMatch(/^\/tmp\//);
  expect(existsSync(dirname(stdout.trim()))).toBe(false);
  expect(status).toBe(1);
  expect(existsSync(cores())).toBe(false);
});

test('una compilación que no deja todos los archivos se rechaza sin tocar lo que había', async () => {
  mkdirSync(cores());
  writeFileSync(join(cores(), LIBRARY), 'el de antes');
  const { build } = compiler({ [LIBRARY]: 'núcleo sin licencia' });
  await expect(ensureMacosCore({ dir: cores(), core: recipe(), build })).rejects.toThrow(LICENSE);
  expect(installed()).toBe('el de antes');
  expect(readdirSync(cores())).toEqual([LIBRARY]);
});

test('son los mismos núcleos que en Windows, con la misma licencia y el mismo nombre', () => {
  const windows = CORES.map(({ name, license, files }) => ({ name, license, library: Object.keys(files)[0].replace(/dll$/, 'dylib') }));
  expect(MACOS_CORES.map(({ name, license, files }) => ({ name, license, library: files[0] }))).toEqual(windows);
  const names = MACOS_CORES.flatMap((core) => core.files);
  expect(new Set(names).size).toBe(names.length); // comparten carpeta: ninguno pisa a otro
});

test('el de 3DS lleva al lado MoltenVK, con su licencia: en macOS dibuja con él', () => {
  expect(MACOS_CORES[1].files).toEqual(['azahar_libretro.dylib', 'azahar-LICENSE.txt', 'libMoltenVK.dylib', 'MoltenVK-LICENSE.txt']);
});

test.each(MACOS_CORES)('$name: su versión y su código son los de la receta, y sus cambios están en este repositorio', (core) => {
  const windows = `tools/core/${basename(core.dir)}`;
  const env = readFileSync(join(core.dir, '..', '..', basename(core.dir), 'source.env'), 'utf8');
  const [, version] = env.match(/^\w+_VERSION=(\S+)$/m);
  const [, build] = env.match(/^SSLINK_BUILD=(\d+)$/m);
  expect(core.version).toBe(`${version}-sslink.${build}`);
  const commits = [...env.matchAll(/_COMMIT=([0-9a-f]{40})$/gm)].map(([, commit]) => commit);
  expect(commits).not.toEqual([]);
  for (const commit of commits) expect(core.source).toContain(`/tree/${commit}`);
  expect(core.source).toContain(`${windows} y tools/core/macos`);
  expect(core.source).not.toMatch(/sin cambios|sin modificar|\/releases\//i); // para macOS no hay ninguna release que enlazar
  expect(existsSync(join(core.dir, 'build.sh'))).toBe(true);
});
