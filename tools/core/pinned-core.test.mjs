import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { CORE, ensureCore, sha256, TAR } from './pinned-core.mjs';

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

test('la ficha apunta a una versión concreta, nunca a «la última»', () => {
  // La etiqueta de la release: v<versión> en la oficial, core-<versión> en la propia (ADR 0032).
  expect([`/download/v${CORE.version}/`, `/download/core-${CORE.version}/`].some((part) => CORE.url.includes(part))).toBe(true);
  expect(CORE.url).not.toMatch(/latest|nightly/);
  expect(CORE.files['melondsds_libretro.dll'].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(existsSync(TAR) || process.platform !== 'win32').toBe(true);
});

test('si el núcleo fijado es el propio, el aviso de licencias apunta a su release y no a la del oficial (ADR 0032)', () => {
  expect(CORE.source).toEqual(expect.any(String));
  if (CORE.version.includes('-sslink')) {
    expect(CORE.source).toContain(`/releases/tag/core-${CORE.version}`);
    expect(CORE.url).toContain(`/releases/download/core-${CORE.version}/`);
    expect(CORE.source).not.toMatch(/sin modificar/i);
  }
});
