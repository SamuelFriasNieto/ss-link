import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { HASH_CHUNK, rememberSha1, romFile } from '../../src/engine/rom-file';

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

const sha1 = (bytes: number[]) => createHash('sha1').update(Uint8Array.from(bytes)).digest('hex');

test('la huella de un juego grande se recuerda mientras el archivo no cambie', async () => {
  const path = file([1, 2, 3]);
  const open = rememberSha1(join(dirname(path), 'huellas.json'), 3);
  const when = new Date(1_700_000_000_000);
  utimesSync(path, when, when);
  expect(await open(path).sha1()).toBe(sha1([1, 2, 3]));
  // Mismo tamaño y misma fecha: no lo vuelve a leer, así que no ve el cambio.
  writeFileSync(path, Uint8Array.of(4, 5, 6));
  utimesSync(path, when, when);
  expect(await open(path).sha1()).toBe(sha1([1, 2, 3]));
  utimesSync(path, when, new Date(1_700_000_001_000));
  expect(await open(path).sha1()).toBe(sha1([4, 5, 6]));
  writeFileSync(path, Uint8Array.of(4, 5, 6, 7));
  expect(await open(path).sha1()).toBe(sha1([4, 5, 6, 7]));
});

test('uno pequeño se lee siempre, y unas huellas estropeadas no impiden abrirlo', async () => {
  const path = file([1, 2, 3]);
  const notes = join(dirname(path), 'huellas.json');
  const when = new Date(1_700_000_000_000);
  utimesSync(path, when, when);
  await rememberSha1(notes, 4)(path).sha1();
  writeFileSync(path, Uint8Array.of(4, 5, 6));
  utimesSync(path, when, when);
  expect(await rememberSha1(notes, 4)(path).sha1()).toBe(sha1([4, 5, 6]));
  for (const broken of ['{', 'null', JSON.stringify({ [path]: { size: 3, modified: when.getTime(), sha1: 7 } })]) {
    writeFileSync(notes, broken);
    expect(await rememberSha1(notes, 3)(path).sha1()).toBe(sha1([4, 5, 6]));
  }
  // Una carpeta donde no se puede escribir tampoco.
  expect(await rememberSha1(join(dirname(path), 'no', 'huellas.json'), 3)(path).sha1()).toBe(sha1([4, 5, 6]));
});
