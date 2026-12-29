import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { HASH_CHUNK, romFile } from '../../src/engine/rom-file';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function file(bytes: ArrayLike<number>): string {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-rom-'));
  dirs.push(dir);
  const path = join(dir, 'juego.nds');
  writeFileSync(path, Uint8Array.from(bytes));
  return path;
}

test('lee el trozo pedido del archivo, sin cargarlo entero', async () => {
  const rom = romFile(file([0, 1, 2, 3, 4, 5, 6, 7]));
  expect([...(await rom.read(2, 3))]).toEqual([2, 3, 4]);
  expect([...(await rom.read(0, 1))]).toEqual([0]);
});

test('más allá del final da los bytes que hay', async () => {
  const rom = romFile(file([9, 8, 7]));
  expect([...(await rom.read(1, 10))]).toEqual([8, 7]);
  expect([...(await rom.read(5, 2))]).toEqual([]);
});

test('la huella es la del archivo entero, aunque se lea a trozos', async () => {
  const bytes = Uint8Array.from({ length: HASH_CHUNK + 3 }, (_, i) => (i * 31) >> 3);
  expect(await romFile(file(bytes)).sha1()).toBe(createHash('sha1').update(bytes).digest('hex'));
  expect(await romFile(file([])).sha1()).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
});

test('un archivo que no existe da error, no una huella', async () => {
  await expect(romFile(join(tmpdir(), 'no-existe.nds')).sha1()).rejects.toThrow(/ENOENT/);
});
