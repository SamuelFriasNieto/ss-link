// Construye el instalador de Windows (ADR 0016) en apps/desktop/installer/. Uso:
//   pnpm --filter @ss-link/desktop installer [--version=0.3.1] [--previous=<carpeta>] [--test]
// Sin `--version`, la de package.json (al publicar, la que eligió release-please, ADR 0017); `--previous` es una carpeta con el RELEASES y el
// paquete completo (*-full.nupkg) de la versión anterior, para crear además el diferencial; `--test` hace la variante de prueba.
import { createPackageWithOptions, extractFile, listPackage } from '@electron/asar';
import { packager } from '@electron/packager';
import { createWindowsInstaller } from 'electron-winstaller';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CORES, ensureCore } from '../../../tools/core/pinned-core.mjs';
import { buildApp } from '../build.mjs';
import { forbiddenFiles, interfaceProblem, notices, previousFiles, releaseVersion, versionProblem } from '../src/build/installer.ts';
import { PRODUCT, TEST_PRODUCT } from '../src/build/product.ts';

const here = fileURLToPath(new URL('..', import.meta.url));
const root = join(here, '..', '..');
const { values: args } = parseArgs({
  options: { previous: { type: 'string' }, test: { type: 'boolean', default: false }, version: { type: 'string' } },
});

const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
const version = releaseVersion(args.version ?? pkg.version);
const product = args.test ? TEST_PRODUCT : PRODUCT;
const exe = `${product.name}.exe`;
const out = join(here, 'installer', args.test ? `prueba-${version}` : version);
const work = join(here, 'installer', '.work');
const icon = join(here, 'assets', 'icon.ico');
const require = createRequire(import.meta.url);
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`));

rmSync(out, { recursive: true, force: true });
rmSync(work, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. Una carpeta solo con lo que necesita la app. koffi es lo único que esbuild no puede empaquetar.
const stage = join(work, 'app');
// `::warning::` sale destacado en GitHub Actions: sin la clave, la versión se publicaría sin estadísticas y nadie lo vería.
if (!process.env.POSTHOG_KEY) console.log('::warning::Sin POSTHOG_KEY: esta app no enviará estadísticas (docs/estadisticas.md)');
await buildApp({ outDir: join(stage, 'dist'), product });
writeFileSync(
  join(stage, 'package.json'),
  JSON.stringify({ name: product.id, productName: product.name, version, description: pkg.description, license: pkg.license, main: 'dist/main.js' }, null, 2),
);
const koffi = dirname(require.resolve('koffi'));
const koffiNative = dirname(createRequire(join(koffi, 'index.cjs')).resolve('@koromix/koffi-win32-x64'));
const RUNTIME = /\.(cjs|js|json|node)$/; // sin su código C++, su documentación ni sus cabeceras
for (const [from, name] of [
  [koffi, 'koffi'],
  [koffiNative, '@koromix/koffi-win32-x64'],
]) {
  for (const file of readdirSync(from, { recursive: true })) if (RUNTIME.test(file)) cpSync(join(from, file), join(stage, 'node_modules', name, file));
}

// 2. Fuera del paquete de la app: los núcleos y las licencias.
const cores = join(work, 'cores');
const licenses = join(work, 'licenses');
const packed = [];
for (const core of CORES) {
  await ensureCore({ dir: join(root, 'cores'), core });
  const names = Object.keys(core.files);
  const [dll, licenseFile] = [names.find((f) => f.endsWith('.dll')), names.find((f) => f.endsWith('-LICENSE.txt'))];
  cpSync(join(root, 'cores', dll), join(cores, dll));
  packed.push({ name: core.name, version: core.version, source: core.source, license: core.license, dll, licenseFile });
}
const electron = packageDir('electron');
for (const [name, from] of Object.entries({
  'ss-link-LICENSE.txt': join(root, 'LICENSE'),
  ...Object.fromEntries(packed.map(({ licenseFile }) => [licenseFile, join(root, 'cores', licenseFile)])),
  'koffi-LICENSE.txt': join(koffi, 'LICENSE.txt'),
  'squirrel-LICENSE.txt': join(here, 'assets', 'squirrel-LICENSE.txt'),
  'react-LICENSE.txt': join(packageDir('react'), 'LICENSE'),
  'figtree-LICENSE.txt': join(dirname(require.resolve('@fontsource-variable/figtree/package.json')), 'LICENSE'),
  'electron-LICENSE.txt': join(electron, 'dist', 'LICENSE'),
  'chromium-LICENSES.html': join(electron, 'dist', 'LICENSES.chromium.html'),
})) {
  cpSync(from, join(licenses, name));
}
writeFileSync(join(licenses, 'LEEME.txt'), notices({ version, repoUrl: product.repoUrl, cores: packed }));

// 3. La app con Electron. El ejecutable (250 MB) sale idéntico en todas las versiones con el mismo Electron, y así las
// actualizaciones solo bajan lo que cambia: por eso no lleva nuestra versión, sino la de Electron, y el asar se hace
// aparte (packager grabaría en él la huella del asar, que la app no usa).
const electronVersion = JSON.parse(readFileSync(join(electron, 'package.json'), 'utf8')).version;
const [appDir] = await packager({
  dir: stage,
  out: work,
  name: product.name,
  platform: 'win32',
  arch: 'x64',
  electronVersion,
  appVersion: electronVersion,
  prune: false, // la carpeta ya lleva solo lo necesario
  asar: false,
  extraResource: [cores, licenses],
  icon,
  appCopyright: 'ss-link, GPL-3.0-or-later',
  win32metadata: { CompanyName: product.name, ProductName: product.name, FileDescription: product.name },
  quiet: true,
});
const resources = join(appDir, 'resources');
// packager ha puesto su `appVersion` (la de Electron) en el package.json, y de ahí sale app.getVersion(): vuelve el nuestro.
cpSync(join(stage, 'package.json'), join(resources, 'app', 'package.json'));
await createPackageWithOptions(join(resources, 'app'), join(resources, 'app.asar'), { unpack: '**/*.node' });
rmSync(join(resources, 'app'), { recursive: true });

// 4. Antes de repartirla: que no lleve nada privado, que diga su versión, que cargue los núcleos y que abra su ventana.
const files = [
  ...readdirSync(appDir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => relative(appDir, join(f.parentPath, f.name))),
  ...listPackage(join(resources, 'app.asar'), { isPack: false }),
];
const forbidden = forbiddenFiles(files);
if (forbidden.length) throw new Error(`El paquete lleva archivos que no pueden salir de aquí: ${forbidden.join(', ')}`);

const wrongVersion = versionProblem(extractFile(join(resources, 'app.asar'), 'package.json').toString('utf8'), version);
if (wrongVersion) throw new Error(`La app empaquetada ${wrongVersion}`);

const probe = `
  const { join } = require('node:path');
  const koffi = require(join(process.resourcesPath, 'app.asar', 'node_modules', 'koffi'));
  for (const dll of ${JSON.stringify(packed.map(({ dll }) => dll))}) {
    const core = koffi.load(join(process.resourcesPath, 'cores', dll));
    console.log(dll, 'api', core.func('unsigned int retro_api_version()')());
  }
`;
const api = execFileSync(join(appDir, exe), ['-e', probe], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60_000 });
for (const { dll } of packed) if (!api.includes(`${dll} api 1`)) throw new Error(`La app empaquetada no carga ${dll}: ${api}`);
const shot = join(work, 'ventana.png');
execFileSync(join(appDir, exe), [`--data-dir=${join(work, 'datos')}`, `--screenshot=${shot}`, '--after=5000'], { stdio: 'ignore', timeout: 60_000 });
const problem = existsSync(`${shot}.txt`) ? interfaceProblem(readFileSync(`${shot}.txt`, 'utf8')) : 'no abre su ventana';
if (problem) throw new Error(`La app empaquetada no funciona: ${problem}`);

// 5. El instalador y los paquetes de actualización.
const previousDir = args.previous && resolve(process.env.INIT_CWD ?? process.cwd(), args.previous);
const previous = previousDir && previousFiles(readdirSync(previousDir));
if (previous) for (const file of Object.values(previous)) cpSync(join(previousDir, file), join(out, file)); // Squirrel los busca aquí
const setupExe = `${product.name}-Setup.exe`;
await createWindowsInstaller({
  appDirectory: appDir,
  outputDirectory: out,
  name: product.id,
  title: product.name,
  exe,
  version,
  authors: product.name,
  description: pkg.description,
  setupExe,
  setupIcon: icon,
  iconUrl: `${product.repoUrl}/raw/main/apps/desktop/assets/icon.ico`,
  noMsi: true,
});
if (previous) {
  rmSync(join(out, previous.full)); // ya está publicado en su versión
  if (!readdirSync(out).some((f) => f.endsWith('-delta.nupkg'))) throw new Error('Squirrel no ha creado el paquete diferencial.');
}
rmSync(work, { recursive: true, force: true });

console.log(`Listo en ${out}:`);
for (const file of readdirSync(out)) console.log(`  ${file} (${(statSync(join(out, file)).size / 1e6).toFixed(2)} MB)`);
