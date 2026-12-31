import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';

// Lo común a los build.sh de aquí (ADR 0081). Es para el bash de macOS: en Windows no se usa.
const mac = test.runIf(process.platform === 'darwin');

let tmp;
beforeEach(() => (tmp = mkdtempSync(join(tmpdir(), 'sslink macos-')))); // con un espacio: una ruta de Mac los lleva a menudo
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** Lo que hace un build.sh con lo de common.sh: con sus mismas opciones de bash. */
function run(script, args = [], env = {}) {
  const command = `set -euo pipefail; work="$WORK"; . "$0"; ${script}; echo sigue`;
  const { status, stdout, stderr } = spawnSync('/bin/bash', ['-c', command, join(__dirname, 'common.sh'), ...args], {
    encoding: 'utf8',
    env: { ...process.env, WORK: tmp, ...env },
  });
  return { status, stdout, stderr };
}

/** Un programa de mentira, por delante del de verdad. */
function fake(name, script) {
  write(join(tmp, 'bin', name), `#!/bin/sh\n${script}\n`);
  chmodSync(join(tmp, 'bin', name), 0o755);
  return { PATH: `${join(tmp, 'bin')}:${process.env.PATH}` };
}

mac('la carpeta de trabajo es nueva: no toca una que ya exista', () => {
  write(join(tmp, 'mía', 'trabajo-sin-commit.txt'), 'no me borres');
  const { status, stderr } = run('start "$@"', [join(tmp, 'mía')]);
  expect(status).toBe(1);
  expect(stderr).toMatch(/has to be a new one/);
  expect(readdirSync(join(tmp, 'mía'))).toEqual(['trabajo-sin-commit.txt']);
});

mac('sin carpeta de trabajo, dice cómo se usa', () => {
  expect(run('start "$@"')).toMatchObject({ status: 1, stderr: expect.stringMatching(/^Usage: /) });
});

mac('compila con lo que trae el núcleo, tenga lo que tenga puesto esta persona para compilar otras cosas', () => {
  write(join(tmp, 'de otro', 'suyo.h'), '#error "este no es el del núcleo"');
  write(join(tmp, 'del núcleo', 'suyo.h'), '');
  write(join(tmp, 'a.c'), '#include <suyo.h>\nint uno(void) { return 1; }\n');
  const env = { CPATH: join(tmp, 'de otro'), CFLAGS: `-I${join(tmp, 'de otro')}`, MACOSX_DEPLOYMENT_TARGET: '26.0', CDPATH: `.:${tmp}` };
  const { status, stdout, stderr } = run(
    'start "$1"; "$CC" ${CFLAGS:-} -isystem "$2" -dynamiclib -o "$work/uno.dylib" "$3"; finish_library "$work/uno.dylib"',
    [join(tmp, 'nueva'), join(tmp, 'del núcleo'), join(tmp, 'a.c')],
    env,
  );
  expect(stderr).toBe('');
  expect(stdout).toMatch(/== uno\.dylib: \w+, macOS 13\.5 or later\nsigue/);
  expect(status).toBe(0);
  expect(readdirSync(join(tmp, 'nueva', 'pkg'))).toEqual(['uno.dylib']);
});

mac('/usr/local/include no pasa por delante de lo que trae el núcleo', () => {
  const { stdout } = run('start "$1"; "$CC" -E -x c -v /dev/null 2>&1', [join(tmp, 'nueva')]);
  expect(stdout).toMatch(/#include <\.\.\.> search starts here/);
  expect(stdout).not.toMatch(/(^ |")\/usr\/local\/include/m); // entre comillas, cuando este Mac no la tiene
});

mac('si no hay compilador, sale lo que dice macOS y cómo se arregla', () => {
  const env = fake('xcrun', 'echo "xcrun: error: You have not agreed to the Xcode license agreements." >&2; exit 69');
  const { status, stderr } = run('start "$@"', [join(tmp, 'nueva')], env);
  expect(status).toBe(1);
  expect(stderr).toMatch(/You have not agreed[^]*If Apple's command line tools are missing: xcode-select --install/);
  expect(existsSync(join(tmp, 'nueva'))).toBe(false);
});

mac('con unas herramientas de Xcode demasiado viejas, lo dice antes de empezar', () => {
  const env = fake('xcrun', `echo "${join(tmp, 'bin', 'clang')}"`);
  fake('clang', 'echo 14.0.3');
  expect(run('start "$@"', [join(tmp, 'nueva')], env)).toMatchObject({ status: 1, stderr: expect.stringMatching(/tools 15 or later.*14\.0\.3/) });
});

// Si CMake está en Aplicaciones, lo encuentra: aquí no se puede quitar.
test.runIf(process.platform === 'darwin' && !existsSync('/Applications/CMake.app'))('sin CMake, dice de dónde se saca', () => {
  const env = fake('xcrun', `echo "${join(tmp, 'bin', 'clang')}"`);
  fake('clang', 'echo 17.0.0');
  const { status, stderr } = run('start "$@"', [join(tmp, 'nueva')], { PATH: `${env.PATH.split(':')[0]}:/usr/bin:/bin` });
  expect(status).toBe(1);
  expect(stderr).toMatch(/CMake is missing.*brew install cmake/);
});

mac('si no se puede firmar una biblioteca, dice por qué', () => {
  write(join(tmp, 'a.c'), 'int uno(void) { return 1; }\n');
  const env = fake('codesign', 'echo "resource fork, Finder information, or similar detritus not allowed" >&2; exit 1');
  const { status, stderr } = run(
    'start "$1"; "$CC" -dynamiclib -o "$work/uno.dylib" "$2"; finish_library "$work/uno.dylib"',
    [join(tmp, 'nueva'), join(tmp, 'a.c')],
    env,
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/Can't sign uno\.dylib: resource fork/);
});

mac('una biblioteca que usa otra que no trae macOS no vale', () => {
  write(join(tmp, 'a.c'), 'int uno(void) { return 1; }\n');
  write(join(tmp, 'b.c'), 'int uno(void); int dos(void) { return uno() + 1; }\n');
  const { status, stderr } = run(
    'start "$1"; "$CC" -dynamiclib -install_name /opt/homebrew/lib/uno.dylib -o "$work/uno.dylib" "$2"; "$CC" -dynamiclib -o "$work/dos.dylib" "$3" "$work/uno.dylib"; finish_library "$work/dos.dylib"',
    [join(tmp, 'nueva'), join(tmp, 'a.c'), join(tmp, 'b.c')],
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/dos\.dylib uses libraries that don't come with macOS: \/opt\/homebrew\/lib\/uno\.dylib/);
});

mac('una biblioteca que pide un macOS más nuevo que el de la app no vale', () => {
  write(join(tmp, 'a.c'), 'int uno(void) { return 1; }\n');
  const build = 'start "$1"; "$CC" -mmacosx-version-min=14.0 -dynamiclib -o "$work/uno.dylib" "$2"; finish_library "$work/uno.dylib"';
  const { status, stdout, stderr } = run(build, [join(tmp, 'nueva'), join(tmp, 'a.c')]);
  expect(status).toBe(1);
  expect(stdout).not.toMatch(/sigue/);
  expect(stderr).toMatch(/uno\.dylib needs macOS 14\.0, and the app opens from 13\.5 on/);
});

mac('una descarga vale si su huella es la que se espera, y si no, no sigue', () => {
  write(join(tmp, 'de internet'), 'MoltenVK');
  const url = pathToFileURL(join(tmp, 'de internet')).href;
  const sha256 = createHash('sha256').update('MoltenVK').digest('hex');
  expect(run('download "$@"', [url, sha256, join(tmp, 'buena')])).toMatchObject({ status: 0, stdout: expect.stringMatching(/sigue/) });
  expect(readFileSync(join(tmp, 'buena'), 'utf8')).toBe('MoltenVK');
  const { status, stdout, stderr } = run('download "$@"', [url, sha256.replace(/./g, '0'), join(tmp, 'otra')]);
  expect(status).toBe(1);
  expect(stdout).not.toMatch(/sigue/);
  expect(stderr).toMatch(/isn't the expected file/);
});

/** Un parche que cambia la única línea de un archivo. */
const patch = (from, to) => `diff --git a/a.c b/a.c\n--- a/a.c\n+++ b/a.c\n@@ -1 +1 @@\n-${from}\n+${to}\n`;

/** Un código y sus parches. Sin git, como el de Azahar, y dentro de un repositorio: ahí git se salta los parches sin decir nada. */
function code(patches) {
  spawnSync('git', ['init', '-q', tmp]);
  mkdirSync(join(tmp, 'trabajo'));
  write(join(tmp, 'trabajo', 'código', 'a.c'), 'uno\n');
  for (const [name, text] of Object.entries(patches)) write(join(tmp, name), text);
  const files = [join(tmp, 'trabajo', 'código'), ...Object.keys(patches).map((name) => join(tmp, name))];
  return {
    apply: (...more) => run('apply_patches "$@"', [...files, ...more], { WORK: join(tmp, 'trabajo') }),
    now: () => readFileSync(join(files[0], 'a.c'), 'utf8').trim(),
  };
}

mac('pone los parches en el orden en que se le dan: los de Windows y, encima, los de aquí', () => {
  const { apply, now } = code({ 'windows/z.patch': patch('uno', 'dos'), 'macos/a.patch': patch('dos', 'tres') });
  expect(apply()).toMatchObject({ status: 0, stderr: '' });
  expect(now()).toBe('tres');
});

mac('si un núcleo no lleva parches en Windows, el patrón que deja bash no molesta', () => {
  const { apply, now } = code({ 'macos/a.patch': patch('uno', 'dos') });
  expect(apply(join(tmp, 'windows', '*.patch')).status).toBe(0);
  expect(now()).toBe('dos');
});

mac('si un parche no se aplica, no sigue', () => {
  const { apply } = code({ 'windows/a.patch': patch('otra cosa', 'dos'), 'macos/a.patch': patch('uno', 'tres') });
  const { status, stdout, stderr } = apply();
  expect(status).not.toBe(0);
  expect(stdout).not.toMatch(/sigue/);
  expect(stderr).toMatch(/a\.c/);
});

// melonds/build.sh los reparte por el nombre: con otro se quedaría fuera, y el núcleo de macOS no llevaría ese cambio.
test('cada parche de melonDS dice en su nombre a cuál de los dos códigos va', () => {
  const names = [join(__dirname, '..', 'melonds'), join(__dirname, 'melonds')].flatMap((folder) => readdirSync(join(folder, 'patches')));
  expect(names.filter((name) => !/^(melonDS|melonds-ds)-.+\.patch$/.test(name))).toEqual([]);
});
