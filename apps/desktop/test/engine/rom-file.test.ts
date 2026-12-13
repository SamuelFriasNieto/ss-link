import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { romFile } from '../../src/engine/rom-file';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function file(bytes: number[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-rom-'));
  dirs.push(dir);
  const path = join(dir, 'juego.nds');
  writeFileSync(path, new Uint8Array(bytes));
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
