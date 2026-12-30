import { isUnavailable, type Memory, type MemoryPart, MemoryView } from '@ss-link/core';
import { beforeEach, expect, test } from 'vitest';
import { BLOCK_SIZE as DUO_SIZE } from '../duo-battle/program';
import { SIZE as CAP_SIZE } from '../exp-share/cap';
import { BLOCK_SIZE as SHARE_SIZE } from '../exp-share/code';
import { game } from '../game';
import { CALLER_SIZE } from '@ss-link/system-nds';
import { LOOK_SIZE } from '../overworld/follower-look';
import { fakeText } from '../test/fake-text';
import { BLOCK_SIZE, buildHook, DATA_AT, findText } from './code';
import { FROM_END, GameInstantText } from './instant-text';
import { texts } from '../texts';

const RAM = { name: 'main', base: 0x02000000, size: 0x400000 };
const rom = fakeText();
const site = findText(rom)!;
const BLOCK = 0x023e0000 - FROM_END;
const hook = buildHook(site, BLOCK);

let ram: Uint8Array;
let writes: { how: 'write' | 'code'; address: number }[];
let canWriteCode: boolean;
const put = (a: number, b: ArrayLike<number>) => ram.set(b, a - RAM.base);
const u32 = (a: number) => new DataView(ram.buffer).getUint32(a - RAM.base, true);
const w32 = (a: number, v: number) => new DataView(ram.buffer).setUint32(a - RAM.base, v, true);
const bytes = (a: number, n: number) => ram.slice(a - RAM.base, a - RAM.base + n);
const memory = {
  regions: () => [RAM],
  read: (_: string, part?: MemoryPart) =>
    part ? new MemoryView({ name: 'main', base: part.address, size: part.length }, bytes(part.address, part.length)) : new MemoryView(RAM, ram.slice()),
  write: (_: string, address: number, b: Uint8Array) => (writes.push({ how: 'write', address }), put(address, b), true),
  writeCode: (_: string, pieces: readonly { address: number; bytes: Uint8Array }[]) => {
    for (const p of pieces) writes.push({ how: 'code', address: p.address });
    if (canWriteCode) for (const p of pieces) put(p.address, p.bytes);
    return canWriteCode;
  },
  checkpoint: () => null,
} as Memory;

const open = async (code: () => Promise<typeof rom | null> = async () => rom) => {
  const text = new GameInstantText({ texts: texts.es, program: game, memory, region: 'main', code });
  text.apply(false);
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return text;
};
const frames = (text: GameInstantText, on: boolean, n = 1) => {
  let last;
  for (let i = 0; i < n; i++) last = text.apply(on);
  return last!;
};
const hooked = () => bytes(site.at, 4).join() === hook.site.bytes.join();
const pristine = () => bytes(site.at, 4).join() === site.game.join();
const data = () => u32(BLOCK + DATA_AT);

beforeEach(() => {
  ram = new Uint8Array(RAM.size);
  writes = [];
  canWriteCode = true;
  put(rom.base, rom.code);
  w32(0x023ffda0, 0x023c0100);
  w32(0x023ffdc4, 0x023e0000);
});

test('su sitio no pisa el de los demás bloques del motor', () => {
  const above = [CALLER_SIZE, DUO_SIZE, SHARE_SIZE, LOOK_SIZE, CAP_SIZE].reduce((a, b) => a + b);
  expect(FROM_END - BLOCK_SIZE).toBeGreaterThanOrEqual(above + 0x10); // el del tope se redondea a 16 bytes
  expect(FROM_END).toBeLessThanOrEqual(0x8000 - 0x100); // el de hablar con los amigos
});

test('apagado no toca nada', async () => {
  const text = await open();
  expect(frames(text, false, 100)).toBe(true);
  expect(writes).toEqual([]);
});

test('al encenderlo cambia el juego una sola vez', async () => {
  const text = await open();
  expect(frames(text, true, 200)).toBe(true);
  expect(hooked()).toBe(true);
  expect(data()).toBe(1);
  expect(writes.filter((w) => w.how === 'code').map((w) => w.address)).toEqual([BLOCK, site.at]);
});

test('apagarlo es poner a cero su dato, y encenderlo otra vez no para el juego', async () => {
  const text = await open();
  frames(text, true, 5);
  writes = [];
  frames(text, false, 5);
  expect([hooked(), data()]).toEqual([true, 0]);
  frames(text, true, 5);
  expect(data()).toBe(1);
  expect(writes).toEqual([
    { how: 'write', address: BLOCK + DATA_AT },
    { how: 'write', address: BLOCK + DATA_AT },
  ]);
});

test('mientras el juego arranca, espera', async () => {
  const text = await open();
  put(site.at, [0, 0, 0, 0]);
  expect(frames(text, true, 5)).toBe(true);
  put(site.at, site.game);
  w32(0x023ffda0, 0); // aún no ha dicho qué memoria sobra
  expect(frames(text, true, 5)).toBe(true);
  expect(writes).toEqual([]);
  w32(0x023ffda0, 0x023c0100);
  frames(text, true, 5);
  expect(hooked()).toBe(true);
});

test('un estado guardado sin el cambio, o el juego al reiniciarse: lo vuelve a poner', async () => {
  const text = await open();
  frames(text, true, 5);
  put(site.at, site.game);
  put(BLOCK, new Uint8Array(BLOCK_SIZE));
  frames(text, true);
  expect([hooked(), data()]).toEqual([true, 1]);
});

test('un estado guardado con el cambio y la opción apagada: lo apaga', async () => {
  const text = await open();
  put(BLOCK, hook.block.bytes);
  put(site.at, hook.site.bytes);
  w32(BLOCK + DATA_AT, 1);
  frames(text, false);
  expect(data()).toBe(0);
});

test('el salto está pero el bloque se ha perdido: encendido lo repone; apagado, devuelve el código del juego', async () => {
  const text = await open();
  for (const on of [true, false]) {
    put(site.at, hook.site.bytes);
    put(BLOCK, new Uint8Array(BLOCK_SIZE));
    frames(text, on);
    expect(on ? hooked() && data() === 1 : pristine()).toBe(true);
  }
});

test('el salto de otra versión de la app, a otro sitio de la memoria libre: pone el suyo o lo quita', async () => {
  const text = await open();
  const old = buildHook(site, BLOCK - 0x200);
  for (const on of [true, false]) {
    put(site.at, old.site.bytes);
    put(old.block.address, old.block.bytes);
    frames(text, on);
    expect(on ? hooked() : pristine()).toBe(true);
  }
});

test('si el emulador no puede, espera antes de volver a intentarlo', async () => {
  const text = await open();
  canWriteCode = false;
  expect(frames(text, true, 50)).toBe(true);
  expect(writes).toHaveLength(2);
  expect(pristine()).toBe(true);
  canWriteCode = true;
  frames(text, true, 60);
  expect(hooked()).toBe(true);
});

test('si el sitio está ocupado, no lo pisa y lo dice', async () => {
  const text = await open();
  put(BLOCK + 20, [1]);
  const can = frames(text, true, 3);
  expect(isUnavailable(can)).toBe(true);
  expect(writes).toEqual([]);
});

test('si el código no se reconoce o la ROM no se puede leer, no se puede', async () => {
  for (const code of [async () => null, () => Promise.reject(new Error('no'))]) {
    const text = await open(code);
    expect(isUnavailable(frames(text, true))).toBe(true);
    expect(isUnavailable(frames(text, false))).toBe(true);
  }
  expect(writes).toEqual([]);
});
