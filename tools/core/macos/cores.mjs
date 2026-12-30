// Los núcleos en macOS (ADR 0081). No hay ninguno publicado que bajar: cada Mac compila los suyos con los build.sh de aquí, del
// mismo código fijado que los de Windows, y los vuelve a compilar cuando cambia algo de lo que depende el resultado.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORE, CORE_3DS, CORE_GBA, matches, sha256 } from '../pinned-core.mjs';

/** El macOS más antiguo en el que cargan los núcleos, y por tanto el que pide la app. */
export const OLDEST_MACOS = /^export MACOSX_DEPLOYMENT_TARGET=(\S+)$/m.exec(readFileSync(new URL('common.sh', import.meta.url), 'utf8'))[1];

/** La carpeta del núcleo de Windows que sale del mismo código. */
const windows = (dir) => join(dir, '..', '..', basename(dir));

/** La carpeta de un núcleo y las líneas CLAVE=valor de su source.env, el de Windows: qué código se compila. */
function recipe(folder) {
  const dir = fileURLToPath(new URL(folder, import.meta.url));
  const lines = readFileSync(join(windows(dir), 'source.env'), 'utf8').matchAll(/^(\w+)=(\S*)/gm);
  return { dir, env: Object.fromEntries(Array.from(lines, ([, key, value]) => [key, value])) };
}

const ds = recipe('melonds');
const n3ds = recipe('azahar');
const gba = recipe('mgba');
const changes = (folder) => `Los cambios y cómo se compila: tools/core/${folder} y tools/core/macos, en el código de ss-link`;

/**
 * Como `CORES` en pinned-core.mjs: `license` y `source` van tal cual en el aviso de licencias de la app, y `files` es lo que
 * queda en cores/, con la biblioteca del núcleo la primera. `dir` es la carpeta de su build.sh.
 */
export const MACOS_CORES = [
  {
    name: CORE.name,
    version: `${ds.env.MELONDSDS_VERSION}-sslink.${ds.env.SSLINK_BUILD}`,
    license: CORE.license,
    source:
      'Con cambios de ss-link (no dibuja el 2D de los fotogramas que no se ven, ADR 0032; en macOS, también la hora, OpenGL y el ' +
      `JIT, ADR 0081). Código: ${ds.env.MELONDSDS_REPO}/tree/${ds.env.MELONDSDS_COMMIT} y ` +
      `${ds.env.MELONDS_REPO}/tree/${ds.env.MELONDS_COMMIT}. ${changes('melonds')}`,
    dir: ds.dir,
    files: ['melondsds_libretro.dylib', 'melondsds-LICENSE.txt'],
  },
  {
    name: CORE_3DS.name,
    version: `${n3ds.env.AZAHAR_VERSION}-sslink.${n3ds.env.SSLINK_BUILD}`,
    license: CORE_3DS.license,
    source:
      'Con cambios de ss-link (Vulkan dentro del núcleo, lectura de la memoria y la hora, ADR 0073; en macOS, con MoltenVK, ADR ' +
      `0081). Código: ${n3ds.env.AZAHAR_REPO}/tree/${n3ds.env.AZAHAR_COMMIT}. ${changes('azahar')}`,
    dir: n3ds.dir,
    // MoltenVK, al lado: es donde lo busca el núcleo.
    files: ['azahar_libretro.dylib', 'azahar-LICENSE.txt', 'libMoltenVK.dylib', 'MoltenVK-LICENSE.txt'],
  },
  {
    name: CORE_GBA.name,
    version: `${gba.env.MGBA_VERSION}-sslink.${gba.env.SSLINK_BUILD}`,
    license: CORE_GBA.license,
    source:
      'Con cambios de ss-link (el sonido del chip, más despacio cuando lo pide el juego, ADR 0080; en macOS, también la hora, ADR ' +
      `0081). Código: ${gba.env.MGBA_REPO}/tree/${gba.env.MGBA_COMMIT}. ${changes('mgba')}`,
    dir: gba.dir,
    files: ['mgba_libretro.dylib', 'mgba-LICENSE.txt'],
  },
];

/** Lo que decide qué núcleo sale: su carpeta, lo común a los tres y, de la de Windows, el código y los parches. */
function ingredients(dir) {
  const list = (folder) =>
    existsSync(folder)
      ? readdirSync(folder, { recursive: true })
          .filter((f) => /\.(sh|env|patch)$/.test(f))
          .sort()
          .map((f) => join(folder, f))
      : [];
  return [join(dir, '..', 'common.sh'), ...list(dir), join(windows(dir), 'source.env'), ...list(join(windows(dir), 'patches'))];
}

/** Su huella: si cambia, el núcleo que haya ya no vale. */
export function recipeHash({ dir }, arch = process.arch) {
  return sha256(JSON.stringify([arch, ...ingredients(dir).map((file) => [relative(dir, file), sha256(readFileSync(file))])]));
}

/** La ficha de un núcleo compilado, a su lado en cores/: con qué receta salió y las huellas de sus archivos. */
const cardName = (core) => `${core.files[0]}.json`;

function isCurrent(dir, core, hash) {
  try {
    const card = JSON.parse(readFileSync(join(dir, cardName(core)), 'utf8'));
    return card.recipe === hash && core.files.every((name) => matches(join(dir, name), card.files[name]));
  } catch {
    return false; // sin ficha, o ilegible: no se sabe de dónde ha salido
  }
}

/** Lo deja en `<work>/pkg`. */
function compile(core, work) {
  console.log(`Building ${core.name} ${core.version} for this Mac: only the first time and when it changes. It takes a few minutes…`);
  execFileSync('bash', [join(core.dir, 'build.sh'), work], { stdio: 'inherit' });
}

/**
 * Deja en `dir` el núcleo que sale de su receta de ahora. Como en `ensureCore`, no se sustituye nada hasta tenerlo todo:
 * si no compila, lo que hubiera sigue como estaba.
 * @returns {Promise<'present' | 'installed'>}
 */
export async function ensureMacosCore({ dir, core, build = compile }) {
  const hash = recipeHash(core);
  if (isCurrent(dir, core, hash)) return 'present';
  // En /tmp, que es la misma para todos: el núcleo lleva dentro la ruta en la que se compiló, y el nombre de la carpeta temporal
  // de la cuenta dice de quién es. En Windows, donde no hay /tmp, solo corren los tests.
  const work = mkdtempSync(join(process.platform === 'darwin' ? '/tmp' : tmpdir(), 'sslink-core-'));
  // Con Ctrl+C, o al cerrar la ventana del terminal, se para el compilador, y esto sigue hasta borrar lo que llevara hecho:
  // puede pasar de 1 GB.
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  const carryOn = () => {};
  for (const signal of signals) process.on(signal, carryOn);
  let tmp;
  try {
    await build(core, join(work, 'core'));
    const pkg = join(work, 'core', 'pkg');
    const missing = core.files.filter((name) => !existsSync(join(pkg, name)));
    if (missing.length) throw new Error(`Building ${core.name} didn't leave ${missing.join(' and ')}: it isn't installed.`);
    mkdirSync(dir, { recursive: true });
    tmp = mkdtempSync(join(dir, '.tmp-'));
    for (const name of core.files) cpSync(join(pkg, name), join(tmp, name));
    const files = Object.fromEntries(core.files.map((name) => [name, sha256(readFileSync(join(tmp, name)))]));
    writeFileSync(join(tmp, cardName(core)), JSON.stringify({ recipe: hash, files }, null, 2));
    for (const name of [...core.files, cardName(core)]) renameSync(join(tmp, name), join(dir, name));
  } finally {
    for (const folder of [work, tmp]) if (folder) rmSync(folder, { recursive: true, force: true });
    for (const signal of signals) process.off(signal, carryOn);
  }
  return 'installed';
}
