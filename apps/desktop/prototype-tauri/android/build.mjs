// PROTOTIPO (#548). Hace la APK de prueba: el proyecto de Android de Tauri con nuestras pantallas (app/), el motor y los núcleos.
// Antes, una vez: node ../build.mjs (deja la ventana en dist-web/ y el TypeScript del motor en dist-quickjs/).
// Uso: node build.mjs --nucleos=<carpeta> --tauri=<carpeta> --salida=<archivo.apk> [--abi=arm64-v8a,x86_64]
//   --nucleos: con melondsds-<abi>.so de cada procesador y, para la 3DS, azahar-<abi>.so (azahar/build.sh). No va ningún juego dentro de la APK.
//   --tauri: donde esté instalado @tauri-apps/cli.
// En el entorno: ANDROID_HOME, ANDROID_NDK_HOME, JAVA_HOME y LIBCLANG_PATH, la carpeta de libclang.dll (la trae Visual Studio
// en VC/Tools/Llvm/x64/bin; el NDK de Windows, no).
// No usa `tauri android build`: en Windows pone la biblioteca con un enlace simbólico, que pide el modo de desarrollador.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const here = fileURLToPath(new URL('.', import.meta.url));
const { ANDROID_HOME, ANDROID_NDK_HOME, JAVA_HOME, LIBCLANG_PATH } = process.env;
for (const [name, path] of Object.entries({ ANDROID_HOME, ANDROID_NDK_HOME, JAVA_HOME, LIBCLANG_PATH }))
  if (!path || !existsSync(path)) throw new Error(`Falta ${name}, o no existe`);
for (const name of ['nucleos', 'tauri', 'salida']) if (!option(name)) throw new Error(`Falta --${name}`);

const run = (command, args, options = {}) => execFileSync(command, args, { stdio: 'inherit', ...options });
const newest = (dir) =>
  join(
    dir,
    readdirSync(dir)
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .at(-1),
  );
const rust = join(here, '../src-tauri');
const project = join(rust, 'gen/android');
const main = join(project, 'app/src/main');
const PACKAGE = 'dev.sslink.prototype';
const LIBRARY = 'ss_link_prototype_lib';
/** El Android más viejo en el que arranca: el mismo de tauri.android.conf.json. */
const MIN_API = 26;
const ABIS = {
  'arm64-v8a': { triple: 'aarch64-linux-android', arch: 'arm64', rust: 'aarch64' },
  x86_64: { triple: 'x86_64-linux-android', arch: 'x86_64', rust: 'x86_64' },
};
const abis = (option('abi') ?? 'arm64-v8a').split(',').map((abi) => {
  if (!ABIS[abi]) throw new Error(`No conozco «${abi}»: ${Object.keys(ABIS).join(', ')}`);
  return { abi, ...ABIS[abi] };
});

/** Solo existe si el proyecto se acabó de preparar. */
const ready = join(project, '.preparado');
if (!existsSync(ready)) {
  rmSync(project, { recursive: true, force: true });
  const cli = createRequire(join(resolve(option('tauri')), 'x.js')).resolve('@tauri-apps/cli/tauri.js');
  const tauri = (...args) => run(process.execPath, [cli, ...args], { cwd: rust, env: { ...process.env, NDK_HOME: ANDROID_NDK_HOME } });
  // El icono de la app, que el .ico lleva dentro como PNG.
  const ico = readFileSync(join(here, '../../assets/icon.ico'));
  const images = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.subarray(ico.readUInt32LE(18 + i * 16)).subarray(0, ico.readUInt32LE(14 + i * 16)));
  const icon = join(rust, 'icons/icon.png');
  mkdirSync(dirname(icon), { recursive: true });
  writeFileSync(
    icon,
    images.find((i) => i.readUInt32BE(0) === 0x89504e47),
  );
  const manifest = readFileSync(join(rust, 'Cargo.toml'));
  tauri('android', 'init', '--ci', '--skip-targets-install');
  writeFileSync(join(rust, 'Cargo.toml'), manifest); // también lo retoca, sin que haga falta
  tauri('icon', icon);
  // La plataforma y las herramientas que hay instaladas, y las bibliotecas sueltas al instalar: el motor abre el núcleo por su ruta.
  const file = join(project, 'app/build.gradle.kts');
  const sdk = /\d+/.exec(basename(newest(join(ANDROID_HOME, 'platforms'))))[0];
  let gradle = readFileSync(file, 'utf8');
  for (const [from, to] of [
    [
      /compileSdk = \d+/,
      `compileSdk = ${sdk}\n    buildToolsVersion = "${basename(newest(join(ANDROID_HOME, 'build-tools')))}"\n    packaging { jniLibs { useLegacyPackaging = true } }`,
    ],
    [/targetSdk = \d+/, `targetSdk = ${sdk}`],
  ]) {
    if (!from.test(gradle)) throw new Error(`Ha cambiado la plantilla de Tauri: no está ${from}`);
    gradle = gradle.replace(from, to);
  }
  writeFileSync(file, gradle);
  writeFileSync(ready, '');
}
cpSync(join(here, 'app'), join(project, 'app'), { recursive: true });

// La ventana, sin lo que solo sirve para medir.
const web = join(here, '../dist-android');
rmSync(web, { recursive: true, force: true });
cpSync(join(here, '../dist-web'), web, { recursive: true });
rmSync(join(web, 'measure.js'));

const llvm = join(ANDROID_NDK_HOME, 'toolchains/llvm/prebuilt/windows-x86_64');
const slashes = (p) => p.replaceAll('\\', '/');
const generated = join(main, 'java', ...PACKAGE.split('.'), 'generated');
mkdirSync(generated, { recursive: true });
const env = {
  ...process.env,
  WRY_ANDROID_PACKAGE: PACKAGE,
  WRY_ANDROID_LIBRARY: LIBRARY,
  WRY_ANDROID_KOTLIN_FILES_OUT_DIR: generated,
  TAURI_ANDROID_PROJECT_PATH: project,
};
for (const { triple } of abis) {
  const id = triple.replaceAll('-', '_');
  const clang = join(llvm, `bin/${triple}${MIN_API}-clang.cmd`);
  env[`CARGO_TARGET_${id.toUpperCase()}_LINKER`] = clang;
  env[`CC_${id}`] = clang;
  env[`AR_${id}`] = join(llvm, 'bin/llvm-ar.exe');
  env[`BINDGEN_EXTRA_CLANG_ARGS_${id}`] =
    `--target=${triple}${MIN_API} --sysroot=${slashes(join(llvm, 'sysroot'))} -isystem ${slashes(join(newest(join(llvm, 'lib/clang')), 'include'))}`;
}
run('cargo', ['build', '--release', '--locked', '--lib', ...abis.flatMap((a) => ['--target', a.triple])], { cwd: rust, env });

rmSync(join(main, 'jniLibs'), { recursive: true, force: true });
for (const { abi, triple } of abis) {
  const libs = join(main, 'jniLibs', abi);
  mkdirSync(libs, { recursive: true });
  copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(rust, 'target'), triple, `release/lib${LIBRARY}.so`), join(libs, `lib${LIBRARY}.so`));
  for (const core of ['melondsds', 'azahar']) {
    const from = join(resolve(option('nucleos')), `${core}-${abi}.so`);
    // El de 3DS (azahar/build.sh) tarda en compilarse: sin él, la APK solo abre juegos de DS.
    if (core === 'azahar' && !existsSync(from)) console.warn(`Sin ${from}: no abrirá juegos de 3DS`);
    else run(join(llvm, 'bin/llvm-strip.exe'), ['--strip-unneeded', from, '-o', join(libs, `lib${core}.so`)]);
  }
}

// «debug» es la firma de pruebas y poder mirar la ventana con adb; el Rust va siempre optimizado, y ya está compilado.
const list = (key) => abis.map((a) => a[key]).join(',');
const already = ['universal', ...abis.map((a) => a.arch)].flatMap((a) => ['-x', `rustBuild${a[0].toUpperCase()}${a.slice(1)}Debug`]);
run(
  join(JAVA_HOME, 'bin/java.exe'),
  [
    '-classpath',
    join(project, 'gradle/wrapper/gradle-wrapper.jar'),
    'org.gradle.wrapper.GradleWrapperMain',
    ':app:assembleUniversalDebug',
    '--console=plain',
    `-PabiList=${list('abi')}`,
    `-ParchList=${list('arch')}`,
    `-PtargetList=${list('rust')}`,
    ...already,
  ],
  { cwd: project },
);
const out = resolve(option('salida'));
mkdirSync(dirname(out), { recursive: true });
copyFileSync(join(project, 'app/build/outputs/apk/universal/debug/app-universal-debug.apk'), out);
console.log(out);
