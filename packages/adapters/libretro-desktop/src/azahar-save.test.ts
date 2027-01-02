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

const dataOf = (low: string, root = dir) => join(root, 'Azahar', 'sdmc', 'Nintendo 3DS', ZEROS, ZEROS, 'title', '00040000', low, 'data');
const mainY = () => join(dataOf('00055e00'), '00000001', 'main');

/** Lo que hace el juego al guardar. */
function gameSaves(...bytes: number[]) {
  mkdirSync(dirname(mainY()), { recursive: true });
  writeFileSync(mainY(), Uint8Array.from(bytes));
}
/** La carpeta de la cuenta, donde Azahar guarda por su cuenta cuando no puede crear la suya en la de partidas (#588). */
const appData = () => join(dir, 'cuenta');
const strayY = () => join(dataOf('00055e00', appData()), '00000001', 'main');
function straySaves(...bytes: number[]) {
  mkdirSync(dirname(strayY()), { recursive: true });
  writeFileSync(strayY(), Uint8Array.from(bytes));
}
const play = (save: AzaharSave, frames: number) => {
  for (let i = 0; i < frames; i++) save.advanced();
};
function started(path = rom(Y)): AzaharSave {
  const save = new AzaharSave(dir, appData());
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

test('encuentra la partida que el núcleo dejó en la carpeta de la cuenta, y no la toca', () => {
  straySaves(4, 4);
  expect([...new AzaharSave(dir, appData()).misplaced(rom(Y))!]).toEqual([4, 4]);
  expect([...readFileSync(strayY())]).toEqual([4, 4]);
});

test('sin partida en la cuenta, vacía, de otro juego o de un programa sin título, no hay nada que traer', () => {
  const save = new AzaharSave(dir, appData());
  expect(save.misplaced(rom(Y))).toBeNull();
  straySaves();
  expect(save.misplaced(rom(Y))).toBeNull();
  straySaves(4);
  expect(save.misplaced(rom(X, 'x.3ds'))).toBeNull();
  const program = join(dir, 'programa.3dsx');
  writeFileSync(program, 'corto');
  expect(save.misplaced(program)).toBeNull();
  expect(new AzaharSave(dir, '').misplaced(rom(Y))).toBeNull(); // Windows no dice cuál es
});

test('si el juego ya ha guardado donde debe, la de la cuenta no es suya: otra ROM del mismo juego empieza de cero', () => {
  straySaves(4);
  started().write(Uint8Array.of(1));
  const second = started(rom(Y, 'otra.3ds')); // vacía la carpeta, pero el juego ya ha pasado por ella
  expect(second.misplaced(rom(Y, 'otra.3ds'))).toBeNull();
});

test('tras cargar un estado, lo que el juego guarde en la carpeta de la cuenta también se entrega', () => {
  straySaves(4, 4);
  const save = started();
  save.write(Uint8Array.of(1, 1));
  const state = Uint8Array.of(8);
  const parts = save.fromState(state);
  expect(parts.state).toBe(state);
  expect(parts.restore()).toBe(true);
  play(save, 3 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([1, 1]); // la que ya estaba allí no es de ahora
  straySaves(5, 5, 5);
  play(save, 3 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([5, 5, 5]);
  gameSaves(6);
  play(save, 3 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([6]);
});

test('sin cargar un estado, lo que otro programa guarde en la carpeta de la cuenta no cuenta', () => {
  const save = started();
  save.write(Uint8Array.of(1, 1));
  straySaves(5, 5, 5);
  play(save, 3 * QUIET_FRAMES);
  expect([...save.read()!]).toEqual([1, 1]);
});
