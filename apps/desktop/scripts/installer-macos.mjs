// Construye la app para macOS (ADR 0081) y la deja en un .dmg en apps/desktop/installer/. Uso, en un Mac:
//   pnpm --filter @ss-link/desktop installer:macos [--version=0.3.1] [--test]
// Como installer.mjs, que es el de Windows, paso a paso. Sale para el procesador de este Mac, y la primera vez compila los
// núcleos: tarda unos minutos.
import { extractFile, listPackage } from '@electron/asar';
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ensureMacosCore, MACOS_CORES, OLDEST_MACOS } from '../../../tools/core/macos/cores.mjs';
import { buildApp } from '../build.mjs';
import { forbiddenFiles, interfaceProblem, notices, releaseVersion, versionProblem } from '../src/build/installer.ts';
import { insideOut, isMachO, tellsWhoBuiltIt } from '../src/build/macos.ts';
import { drawIcon } from '../src/build/macos-icon.ts';
import { PRODUCT, TEST_PRODUCT } from '../src/build/product.ts';

if (process.platform !== 'darwin') throw new Error('The macOS app can only be built on a Mac.');

const here = fileURLToPath(new URL('..', import.meta.url));
const root = join(here, '..', '..');
const { values: args } = parseArgs({ options: { test: { type: 'boolean', default: false }, version: { type: 'string' } } });

const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
const version = releaseVersion(args.version ?? pkg.version);
const product = args.test ? TEST_PRODUCT : PRODUCT;
const out = join(here, 'installer', args.test ? `prueba-${version}` : version);
// Lo que compila esbuild, dentro del repositorio: sus mapas cuentan desde ahí dónde está cada archivo.
const stage = join(here, 'installer', '.work');
// Y la app, fuera: en una carpeta que iCloud sincroniza, como Documentos, macOS puede marcarla, y con esa marca no se deja firmar.
const work = mkdtempSync(join(tmpdir(), 'sslink-app-'));
process.on('exit', () => [stage, work].forEach((folder) => rmSync(folder, { recursive: true, force: true, maxRetries: 5 })));
// Con Ctrl+C, o al cerrar la ventana del terminal, Node se cerraría sin borrarlas.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, (_, number) => process.exit(128 + number));
// Mientras corre otro programa, Node no ve Ctrl+C: esta pausa es para que lo atienda antes de tomarlo por un fallo.
const pause = () => new Promise((go) => setTimeout(go, 100));
process.on('uncaughtException', (error) => pause().then(() => (console.error(error), process.exit(1))));
/** Lanza un programa que, si se corta, no siempre da error. */
async function run(file, args, options) {
  try {
    return execFileSync(file, args, options);
  } finally {
    await pause();
  }
}
const require = createRequire(import.meta.url);
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`));

/** El commit del que sale, o null sin git: cada uno hace la suya de main, que va por delante de la etiqueta de su versión. */
function describe() {
  try {
    return execFileSync('git', ['describe', '--always', '--exclude=*', '--abbrev=40', '--dirty'], {
      cwd: here,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

rmSync(out, { recursive: true, force: true });
rmSync(stage, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. Una carpeta solo con lo que necesita la app. koffi es lo único que esbuild no puede empaquetar.
delete process.env.POSTHOG_KEY; // no se publica, así que no envía nada (ADR 0079). Para enviarlo, antes scrub.ts tiene que conocer las rutas de macOS, y DebugTab.tsx, contarlo
const described = describe();
await buildApp({ outDir: join(stage, 'dist'), product, commit: described?.slice(0, 8) });
writeFileSync(
  join(stage, 'package.json'),
  JSON.stringify({ name: product.id, productName: product.name, version, description: pkg.description, license: pkg.license, main: 'dist/main.js' }, null, 2),
);
const koffi = dirname(require.resolve('koffi'));
const native = `@koromix/koffi-darwin-${process.arch}`;
const koffiNative = dirname(createRequire(join(koffi, 'index.cjs')).resolve(native));
const RUNTIME = /\.(cjs|js|json|node)$/; // sin su código C++, su documentación ni sus cabeceras
for (const [from, name] of [
  [koffi, 'koffi'],
  [koffiNative, native],
]) {
  for (const file of readdirSync(from, { recursive: true })) if (RUNTIME.test(file)) cpSync(join(from, file), join(stage, 'node_modules', name, file));
}

// 2. Fuera del paquete de la app: los núcleos, con MoltenVK al lado del de 3DS, y las licencias.
// En un clon nuevo, Electron aún no está: lo baja su paquete la primera vez que se le pide. Si se corta, que lo bajado se borre.
const usual = tmpdir();
process.env.TMPDIR = work;
require('electron');
process.env.TMPDIR = usual;
const electron = packageDir('electron');
const cores = join(work, 'cores');
const licenses = join(work, 'licenses');
for (const core of MACOS_CORES) {
  await ensureMacosCore({ dir: join(root, 'cores'), core });
  for (const file of core.files) cpSync(join(root, 'cores', file), join(file.endsWith('.dylib') ? cores : licenses, file));
}
for (const [name, from] of Object.entries({
  'ss-link-LICENSE.txt': join(root, 'LICENSE'),
  'koffi-LICENSE.txt': join(koffi, 'LICENSE.txt'),
  'react-LICENSE.txt': join(packageDir('react'), 'LICENSE'),
  'figtree-LICENSE.txt': join(packageDir('@fontsource-variable/figtree'), 'LICENSE'),
  'electron-LICENSE.txt': join(electron, 'dist', 'LICENSE'),
  'chromium-LICENSES.html': join(electron, 'dist', 'LICENSES.chromium.html'),
  'mantle-LICENSE.txt': join(here, 'assets', 'mantle-LICENSE.txt'),
  'reactiveobjc-LICENSE.txt': join(here, 'assets', 'reactiveobjc-LICENSE.txt'),
})) {
  cpSync(from, join(licenses, name));
}
const packed = MACOS_CORES.map(({ files, ...core }) => ({ ...core, licenseFile: files.find((f) => f.endsWith('-LICENSE.txt')) }));
writeFileSync(join(licenses, 'LEEME.txt'), notices({ version, repoUrl: product.repoUrl, described, cores: packed }));

// 3. La app con Electron. Aquí no hay actualizaciones que dependan de que el ejecutable salga igual: lleva nuestra versión.
const [appDir] = await packager({
  dir: stage,
  out: work,
  name: product.name,
  platform: 'darwin',
  arch: process.arch,
  electronVersion: JSON.parse(readFileSync(join(electron, 'package.json'), 'utf8')).version,
  appVersion: version,
  appBundleId: product.bundleId,
  appCategoryType: 'public.app-category.games',
  appCopyright: 'ss-link, GPL-3.0-or-later',
  extendInfo: { LSMinimumSystemVersion: OLDEST_MACOS },
  icon: drawIcon(join(here, 'assets', 'icon.ico'), work),
  prune: false, // la carpeta ya lleva solo lo necesario
  asar: { unpack: '**/*.node' },
  extraResource: [cores, licenses],
  // Lo que lleve bajado y montado, que es lo que más ocupa, también se borra si se cancela.
  tmpdir: work,
  download: { tempDirectory: work },
  quiet: true,
});
const app = join(appDir, `${product.name}.app`);
const resources = join(app, 'Contents', 'Resources');
const files = readdirSync(app, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => relative(app, join(f.parentPath, f.name)));

// 4. La firma. La que trae Electron ya no vale, porque packager lo ha cambiado, y sin ninguna un Mac con Apple Silicon no abre
// la app. Es «ad hoc», sin identidad: la que quita el aviso de la primera vez pide una cuenta de pago de Apple.
const code = files.filter((file) => isMachO(readFileSync(join(app, file))));
await pause(); // leerlos tarda: si han pulsado Ctrl+C mientras, aquí se para
const real = (file) => relative(realpathSync(app), realpathSync(join(app, file)));
for (const file of insideOut(code, real)) execFileSync('codesign', ['--force', '--sign', '-', join(app, file)], { stdio: 'pipe' });
execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'pipe' });

// 5. Antes de repartirla: que no lleve nada privado, que diga su versión, que cargue los núcleos y que abra su ventana.
// Los errores van en inglés: también los lee quien solo quiere jugar, y son para contarlos.
const failure = (what) => new Error(`${what}\nThere is no .dmg. Please tell us: ${product.repoUrl}/issues`);
const asar = join(resources, 'app.asar');
const forbidden = forbiddenFiles([...files, ...listPackage(asar, { isPack: false })]);
if (forbidden.length) throw failure(`The packaged app has files that can't leave this Mac: ${forbidden.join(', ')}`);
// Lo que se compila en este Mac puede llevar escrita la carpeta donde se hizo, y con ella de quién es.
const madeHere = [asar, ...readdirSync(join(resources, 'cores')).map((file) => join(resources, 'cores', file))];
const personal = madeHere.filter((file) => tellsWhoBuiltIt(readFileSync(file), homedir()));
if (personal.length) throw failure(`The packaged app says who built it: ${personal.map((file) => relative(app, file)).join(', ')}`);

if (versionProblem(extractFile(asar, 'package.json').toString('utf8'), version)) throw failure(`The packaged app doesn't say that it is version ${version}.`);

const exe = join(app, 'Contents', 'MacOS', product.name);
const libraries = MACOS_CORES.flatMap((core) => core.files.filter((file) => file.endsWith('.dylib')));
const probe = `
  const { join } = require('node:path');
  const koffi = require(join(process.resourcesPath, 'app.asar', 'node_modules', 'koffi'));
  for (const file of ${JSON.stringify(libraries)}) { // también MoltenVK, que el núcleo de 3DS no carga hasta que dibuja
    const library = koffi.load(join(process.resourcesPath, 'cores', file));
    if (file.endsWith('_libretro.dylib')) console.log(file, 'api', library.func('unsigned int retro_api_version()')());
  }
`;
const api = execFileSync(exe, ['-e', probe], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60_000 });
for (const {
  files: [library],
} of MACOS_CORES)
  if (!api.includes(`${library} api 1`)) throw failure(`The packaged app doesn't load ${library}: ${api}`);
const shot = join(work, 'ventana.png');
await run(exe, [`--data-dir=${join(work, 'datos')}`, `--screenshot=${shot}`, '--after=5000'], { stdio: 'ignore', timeout: 60_000 });
const said = existsSync(`${shot}.txt`) ? readFileSync(`${shot}.txt`, 'utf8').trim() : '';
if (interfaceProblem(said)) throw failure(`The packaged app doesn't open well. Its window says: ${said.slice(0, 200) || '(nothing)'}`);

// 6. El .dmg: la app y, al lado, Aplicaciones, para arrastrarla allí.
const volume = join(work, 'dmg');
mkdirSync(volume);
renameSync(app, join(volume, `${product.name}.app`)); // moverla y no copiarla: Node haría absolutos los enlaces de sus frameworks
symlinkSync('/Applications', join(volume, 'Applications'));
const dmg = join(out, `${product.name}-macos-${process.arch}.dmg`);
// hdiutil monta un volumen para llenarlo, y a veces macOS aún lo está mirando cuando lo quiere soltar («Resource busy»): se repite.
for (let left = 2; !existsSync(dmg); left--) {
  try {
    await run('hdiutil', ['create', '-volname', product.name, '-srcfolder', volume, '-format', 'ULMO', dmg], { stdio: 'pipe' });
  } catch (error) {
    if (!left) throw error;
  }
}

console.log(`Done, in ${out}:`); // en inglés: aquí lo lanza quien quiere jugar, con el README
for (const file of readdirSync(out)) console.log(`  ${file} (${(statSync(join(out, file)).size / 1e6).toFixed(2)} MB)`);
