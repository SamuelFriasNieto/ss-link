import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { AzaharSave, QUIET_FRAMES } from './azahar-save';

const ZEROS = '0'.repeat(32);
const Y = 0x0004000000055e00n;
const X = 0x0004000000055d00n;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sslink-azahar-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Lo justo de un cartucho para saber su título. */
function rom(titleId: bigint, name = 'juego.3ds'): string {
  const bytes = Buffer.alloc(0x4200);
  bytes.write('NCSD', 0x100, 'ascii');
  bytes.writeUInt32LE(0x4000 / 0x200, 0x120);
  bytes.write('NCCH', 0x4100, 'ascii');
  bytes.writeBigUInt64LE(titleId, 0x4118);
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
}

const dataOf = (low: string) => join(dir, 'Azahar', 'sdmc', 'Nintendo 3DS', ZEROS, ZEROS, 'title', '00040000', low, 'data');
const mainY = () => join(dataOf('00055e00'), '00000001', 'main');

/** Lo que hace el juego al guardar. */
function gameSaves(...bytes: number[]) {
  mkdirSync(dirname(mainY()), { recursive: true });
  writeFileSync(mainY(), Uint8Array.from(bytes));
}
const play = (save: AzaharSave, frames: number) => {
  for (let i = 0; i < frames; i++) save.advanced();
};
function started(path = rom(Y)): AzaharSave {
  const save = new AzaharSave(dir);
  save.start(path);
  return save;
}

test('pone la partida donde la busca Azahar, con la ficha sin la que el juego empezaría de cero', () => {
  const save = started();
  expect(save.write(Uint8Array.of(1, 2, 3))).toBe(true);
  expect([...readFileSync(mainY())]).toEqual([1, 2, 3]);
  expect(readdirSync(dataOf('00055e00')).sort()).toEqual(['00000001', '00000001.metadata']);
  expect(readFileSync(join(dataOf('00055e00'), '00000001.metadata')).toString('hex')).toBe('00000400010000000100000001000000');
  expect([...save.read()!]).toEqual([1, 2, 3]);
});

test('al arrancar quita la partida que dejó otra ROM del mismo juego, y no toca la de otro', () => {
  gameSaves(9, 9);
  const other = new AzaharSave(dir);
  other.start(rom(X, 'x.3ds'));
  other.write(Uint8Array.of(5));

  const save = started();
  expect(existsSync(mainY())).toBe(false);
  expect(save.read()).toBeNull();
  expect([...readFileSync(join(dataOf('00055d00'), '00000001', 'main'))]).toEqual([5]);
});

const mac = process.platform === 'darwin';
test.runIf(mac)('crea la carpeta donde guarda el núcleo: sin ella, guardaría en la de la cuenta y la app no vería la partida', () => {
  const saves = join(dir, 'datos de la app', 'saves');
  new AzaharSave(saves).start(rom(Y));
  expect(readdirSync(saves)).toEqual(['Azahar']);
});

test.skipIf(mac)('en Windows no la crea: a quien empezó sin ella le escondería su única partida, que está en la de la cuenta', () => {
  const saves = join(dir, 'datos de la app', 'saves');
  new AzaharSave(saves).start(rom(Y));
  expect(existsSync(saves)).toBe(false);
});

test('lo que guarda el juego se entrega cuando el archivo lleva un rato sin cambiar', () => {
  const save = started();
  save.write(Uint8Array.of(1, 1));
  play(save, 100);
  gameSaves(2, 2, 2);
  play(save, QUIET_FRAMES - 1);
  expect([...save.read()!]).toEqual([1, 1]);
  play(save, 2 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([2, 2, 2]);
});

test('mientras el juego sigue escribiendo, vale la última partida completa', () => {
  const save = started();
  save.write(Uint8Array.of(1, 1));
  for (let n = 1; n <= 20; n++) {
    gameSaves(...new Array<number>(n).fill(7));
    play(save, QUIET_FRAMES / 2);
    expect([...save.read()!]).toEqual([1, 1]);
  }
  play(save, 2 * QUIET_FRAMES);
  expect(save.read()).toHaveLength(20);
});

test('una partida nueva, que crea el juego, también se entrega', () => {
  const save = started();
  play(save, 100);
  expect(save.read()).toBeNull();
  gameSaves(3);
  play(save, 2 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([3]);
});

test('si el archivo se queda vacío o desaparece, no se pierde la última partida completa', () => {
  const save = started();
  save.write(Uint8Array.of(1, 1));
  gameSaves();
  play(save, 3 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([1, 1]);
  rmSync(dirname(mainY()), { recursive: true });
  play(save, 3 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([1, 1]);
});

test('un programa sin título no tiene partida', () => {
  const path = join(dir, 'programa.3dsx');
  writeFileSync(path, 'corto');
  const save = started(path);
  expect(save.write(Uint8Array.of(1))).toBe(false);
  play(save, 100);
  expect(save.read()).toBeNull();
});

test('si no se puede colocar la partida, lo dice', () => {
  const save = started();
  mkdirSync(mainY(), { recursive: true }); // una carpeta donde va el archivo
  expect(save.write(Uint8Array.of(1))).toBe(false);
  expect(save.read()).toBeNull();
});
