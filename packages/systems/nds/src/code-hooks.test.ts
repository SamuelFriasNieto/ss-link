import { type Memory, type MemoryPart, MemoryView } from '@ss-link/core';
import { beforeEach, expect, test } from 'vitest';
import { CodeHooks, type Hooks } from './code-hooks';
import { callTo } from './thumb-asm';

const [BASE, SITE, BLOCK] = [0x02000000, 0x02000100, 0x02002000];
const MARK = 0x4b52414d;
const GAME = Uint8Array.of(1, 2, 3, 4);
const sites = [{ at: SITE, game: GAME }];
const block = new Uint8Array(16);
new DataView(block.buffer).setUint32(0, MARK, true);
block.set([7, 7, 7, 7, 7, 7, 7, 7], 8);
const hooks: Hooks = { block: { address: BLOCK, bytes: block }, sites: [{ address: SITE, bytes: callTo(SITE, BLOCK + 8) }] };
const [ON, OFF] = [Uint8Array.of(9, 0, 0, 0), new Uint8Array(4)];

let ram: Uint8Array;
let how: string[];
let canWriteCode: boolean;
let code: CodeHooks;
const put = (at: number, bytes: Uint8Array) => ram.set(bytes, at - BASE);
const at = (address: number, length = 4) => ram.slice(address - BASE, address - BASE + length);
const memory = {
  read: (_: string, { address, length }: MemoryPart) => new MemoryView({ name: 'main', base: address, size: length }, at(address, length)),
  write: (_: string, address: number, bytes: Uint8Array) => (how.push('write'), put(address, bytes), true),
  writeCode: (_: string, pieces: { address: number; bytes: Uint8Array }[]) => {
    how.push('code');
    if (canWriteCode) for (const p of pieces) put(p.address, p.bytes);
    return canWriteCode;
  },
} as unknown as Memory;

beforeEach(() => {
  ram = new Uint8Array(0x4000);
  how = [];
  canWriteCode = true;
  code = new CodeHooks(memory, 'main', { mark: MARK, at: 4, size: 4 });
});

test('un salto lleva a donde se le dice, hacia delante y hacia atrás', () => {
  // Lo mismo que da un ensamblador de verdad: `bl #0x02000200` y `bl #0x02000000` desde 0x02000100.
  expect([...new Uint16Array(callTo(0x02000100, 0x02000200).buffer)]).toEqual([0xf000, 0xf87e]);
  expect([...new Uint16Array(callTo(0x02000100, 0x02000000).buffer)]).toEqual([0xf7ff, 0xff7e]);
});

test('recién cargado por el juego se cambia sin pausa, con sus datos, y después no se escribe más', () => {
  code.keep(sites, hooks, ON);
  expect(how).toEqual([]);
  put(SITE, GAME);
  code.keep(sites, hooks, ON);
  expect(how).not.toContain('code');
  expect([at(SITE), at(BLOCK + 4)]).toEqual([hooks.sites[0].bytes, ON]);
  how = [];
  code.keep(sites, hooks, ON);
  expect(how).toEqual([]);
});

test('si ya estaba en marcha, con pausa; si el emulador no puede, espera antes de repetir', () => {
  put(SITE, GAME);
  canWriteCode = false;
  for (let i = 0; i < 60; i++) code.keep(sites, hooks, ON);
  expect(how).toEqual(['code']);
  canWriteCode = true;
  for (let i = 0; i < 2; i++) code.keep(sites, hooks, ON);
  expect(at(SITE)).toEqual(hooks.sites[0].bytes);
});

test('un estado guardado por otra versión de la app se pone al día', () => {
  put(BLOCK, block);
  put(BLOCK + 8, Uint8Array.of(5, 5));
  put(SITE, callTo(SITE, BLOCK + 12));
  code.keep(sites, hooks, ON);
  expect([at(SITE), at(BLOCK + 8, 8)]).toEqual([hooks.sites[0].bytes, block.slice(8)]);
});

test('apagar solo cambia los datos, y solo si el bloque es nuestro', () => {
  code.off(BLOCK, OFF);
  expect([how, code.look(BLOCK, 16)]).toEqual([[], 'free']);
  put(SITE, GAME);
  code.keep(sites, hooks, ON);
  code.off(BLOCK, OFF);
  expect([at(BLOCK + 4), at(SITE), code.look(BLOCK, 16)]).toEqual([OFF, hooks.sites[0].bytes, 'ours']);
  put(BLOCK, Uint8Array.of(1, 1, 1, 1));
  expect(code.look(BLOCK, 16)).toBe('taken');
});
