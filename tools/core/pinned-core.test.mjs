import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { CORE, CORES, ensureCore, sha256, TAR } from './pinned-core.mjs';

let tmp;
beforeEach(() => (tmp = mkdtempSync(join(tmpdir(), 'sslink-core-'))));
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

/** Un zip de verdad, con la misma forma que el que publica melonDS DS, y su ficha (versión y huellas). */
function release(dll = 'núcleo bueno') {
  const src = join(tmp, 'src');
  mkdirSync(join(src, 'paquete', 'cores'), { recursive: true });
  writeFileSync(join(src, 'paquete', 'cores', 'nucleo.dll'), dll);
  writeFileSync(join(src, 'paquete', 'cores', 'LICENSE.txt'), 'GPLv3');
  execFileSync(TAR, ['-a', '-cf', join(tmp, 'nucleo.zip'), 'paquete'], { cwd: src });
  const zip = readFileSync(join(tmp, 'nucleo.zip'));
  const core = {
    version: '1.0.0',
    url: 'https://ejemplo.invalid/nucleo.zip',
    zipSha256: sha256(zip),
    files: {
      'nucleo.dll': { from: 'paquete/cores/nucleo.dll', sha256: sha256(Buffer.from(dll)) },
      'nucleo-LICENSE.txt': { from: 'paquete/cores/LICENSE.txt', sha256: sha256(Buffer.from('GPLv3')) },
    },
  };
  return { zip, core };
}

const cores = () => join(tmp, 'cores');
const fetcher = (bytes) => {
  const calls = [];
  return { calls, download: async (url) => (calls.push(url), bytes) };
};

test('sin núcleo, descarga la versión fijada con su licencia y no deja restos', async () => {
  const { zip, core } = release();
  const { calls, download } = fetcher(zip);
  expect(await ensureCore({ dir: cores(), core, download })).toBe('installed');
  expect(calls).toEqual([core.url]);
  expect(readFileSync(join(cores(), 'nucleo.dll'), 'utf8')).toBe('núcleo bueno');
  expect(readdirSync(cores()).sort()).toEqual(['nucleo-LICENSE.txt', 'nucleo.dll']);
});

test('si ya está la versión fijada, no descarga nada', async () => {
  const { zip, core } = release();
  await ensureCore({ dir: cores(), core, download: fetcher(zip).download });
  const { calls, download } = fetcher(zip);
  expect(await ensureCore({ dir: cores(), core, download })).toBe('present');
  expect(calls).toEqual([]);
});

test('si hay otro núcleo, lo sustituye: todos usan el mismo', async () => {
  const { zip, core } = release();
  mkdirSync(cores());
  writeFileSync(join(cores(), 'nucleo.dll'), 'un núcleo de otro día');
  expect(await ensureCore({ dir: cores(), core, download: fetcher(zip).download })).toBe('installed');
  expect(readFileSync(join(cores(), 'nucleo.dll'), 'utf8')).toBe('núcleo bueno');
});

test('una descarga con otra huella se rechaza sin tocar lo que había', async () => {
  const { zip, core } = release();
  mkdirSync(cores());
  writeFileSync(join(cores(), 'nucleo.dll'), 'el de antes');
  const bad = Buffer.concat([zip, Buffer.from('x')]);
  await expect(ensureCore({ dir: cores(), core, download: fetcher(bad).download })).rejects.toThrow(/huella/);
  expect(readFileSync(join(cores(), 'nucleo.dll'), 'utf8')).toBe('el de antes');
  expect(readdirSync(cores())).toEqual(['nucleo.dll']);
});

test('un zip que no trae el archivo esperado se rechaza sin tocar lo que había', async () => {
  const { zip, core } = release();
  mkdirSync(cores());
  writeFileSync(join(cores(), 'nucleo.dll'), 'el de antes');
  core.files['nucleo.dll'].sha256 = sha256(Buffer.from('otra cosa'));
  await expect(ensureCore({ dir: cores(), core, download: fetcher(zip).download })).rejects.toThrow(/nucleo\.dll/);
  expect(readFileSync(join(cores(), 'nucleo.dll'), 'utf8')).toBe('el de antes');
});

test('hay un núcleo por consola, sin archivos que se pisen, y CORE es el de DS', () => {
  expect(CORES.map((core) => Object.keys(core.files)[0])).toEqual(['melondsds_libretro.dll', 'azahar_libretro.dll', 'mgba_libretro.dll']);
  expect(CORES[0]).toBe(CORE);
  const names = CORES.flatMap((core) => Object.keys(core.files));
  expect(new Set(names).size).toBe(names.length); // comparten carpeta: ninguno pisa a otro
  expect(existsSync(TAR) || process.platform !== 'win32').toBe(true);
});

test.each(CORES)('la ficha de $name apunta a una versión concreta, nunca a «la última»', (core) => {
  expect(core.url).toContain(`/releases/download/${core.tag}/`);
  expect(core.tag).toContain(core.version);
  expect(core.url).not.toMatch(/latest|nightly/);
  for (const hash of [core.zipSha256, ...Object.values(core.files).map((f) => f.sha256)]) expect(hash).toMatch(/^[0-9a-f]{64}$/);
});

test('cada núcleo dice su licencia: mGBA no es GPL como los otros dos (ADR 0080)', () => {
  expect(CORES.map((core) => [core.name, core.license])).toEqual([
    ['melonDS DS', 'GNU GPL, versión 3 o posterior'],
    ['Azahar', 'GNU GPL, versión 3 o posterior'],
    ['mGBA', 'Mozilla Public License 2.0'],
  ]);
});

test.each(CORES)('si $name es el nuestro, el aviso de licencias apunta a su release y no a la del oficial (ADR 0032)', (core) => {
  expect(core.source).toEqual(expect.any(String));
  if (core.version.includes('-sslink')) {
    expect(core.source).toContain(`/releases/tag/${core.tag}`);
    expect(core.source).not.toMatch(/sin (modificar|cambios)/i);
  }
});
