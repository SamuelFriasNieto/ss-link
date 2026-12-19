import { MemoryView, type Memory, type MemoryPart } from '@ss-link/core';
import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { expect, test } from 'vitest';
import { BLOCK_SIZE as DUO_SIZE } from '../duo-battle/program';
import { LOOK_SIZE, MARK } from '../overworld/follower-look';
import { CALLER_SIZE } from '../overworld/game-call';
import { BLOCK_SIZE as SHARE_SIZE } from './code';
import { runThumb } from '../test/thumb';
import { capFor, clipCode, findCap, HgssLevelCap } from './cap';

test('cuenta las dos regiones, no baja con Fredo y respeta los extremos', () => {
  expect(capFor(0, -10)).toEqual({ leader: 'Pegaso', level: 13, limit: 3 });
  expect(capFor(1, 0).limit).toBe(17);
  expect(capFor(63, 0)).toEqual({ leader: 'Fredo', level: 34, limit: 35 });
  expect(capFor(255, null)).toEqual({ leader: 'Lance', level: 50, limit: null });
  expect(capFor(511, 0).limit).toBe(53);
  expect(capFor(65535, 50).limit).toBe(100);
  expect(capFor(0, -50).limit).toBe(1);
});

function battle() {
  const code = new Uint8Array(256);
  const words = new Uint16Array(code.buffer);
  words.set([0x1c30, 0x21a1, 0x2200, 0xf628, 0xfd6a, 0x2864, 0xd100, 0xe085, 0x6860, 0x9009, 0x1c28]);
  words.set([0x9913, 0x1a08, 0x63e0, 0x9913, 0x980e, 0x180a, 0x9213, 0x6863], 97);
  const base = 0x02245a62;
  return { code, words, base };
}

test('exige las dos huellas únicas del combate', () => {
  const { base, code, words } = battle();
  expect(findCap({ base, code })).toMatchObject({ gate: base + 10, sum: base + 204 });
  expect(findCap({ base, code: new Uint8Array([...code, ...code]) })).toBeNull();
  words[102] = 0;
  expect(findCap({ base, code })).toBeNull();
});

test.each([[9, 81, 48], [9, 91, 48], [9, 20, 20], [60, 81, 0]])('suma a %i solo lo que cabe de %i', (exp, award, expected) => {
  const ram = new Uint8Array(4096);
  const view = new DataView(ram.buffer);
  const store32 = (at: number, x: number) => view.setUint32(at, x, true);
  const r = new Uint32Array(16);
  r[0] = award;
  r[1] = exp;
  r[13] = 3504;
  ram.set(clipCode(0, 512, 3000));
  store32(512 + 158 * 4, 57);
  store32(3504 + 0x38, award);
  runThumb({ r, store32, load16: (at) => view.getUint16(at, true), load32: (at) => view.getUint32(at, true), calls: new Map([[3000, () => 158]]) }, 0);
  expect(view.getUint32(3504 + 0x38, true)).toBe(expected);
  expect(view.getUint32(3504 + 0x4c, true)).toBe(exp + expected);
  expect(r[2]).toBe(exp + expected);
});

test('aplica la curva de la ROM, actualiza al ganar una medalla y restaura un estado al apagar', async () => {
  const { base, code } = battle();
  const ram = new Uint8Array(0x400000);
  const start = 0x02000000;
  ram.set(code, base - start);
  const view = new DataView(ram.buffer);
  view.setUint32(0x3ffda0, 0x023c0000, true);
  view.setUint32(0x3ffdc4, 0x023e0000, true);
  // Un amigo ya tiene su Pokémon en el mapa (ADR 0049).
  const follower = 0x023e0000 - start - CALLER_SIZE - DUO_SIZE - SHARE_SIZE - LOOK_SIZE;
  view.setUint32(follower, MARK, true);
  const memory = {
    read: (_: string, { address, length }: MemoryPart) => new MemoryView({ name: 'main', base: address, size: length }, ram.slice(address - start, address - start + length)),
    writeCode: (_, pieces) => {
      for (const { address, bytes } of pieces) ram.set(bytes, address - start);
      return true;
    },
  } as Memory;
  const curves = Array.from({ length: 6 }, (_, group) => new Uint8Array(Uint32Array.from({ length: 101 }, (_, n) => n ** 3 + group).buffer));
  const mons = Array.from({ length: 494 }, () => new Uint8Array(20));
  mons[158][19] = 3;
  const bytes = ndsRom({ 'a/0/0/2': narcFile(mons), 'a/0/0/3': narcFile(curves) });
  let badges = 0;
  const rule = new HgssLevelCap(memory, 'main', () => badges, { read: async (a, n) => bytes.slice(a, a + n) }, Promise.resolve({ base, code }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const gate = base - start + 10;
  rule.apply(-10);
  expect([...ram.slice(gate, gate + 4)]).toEqual([3, 0x28, 0, 0xd3]);
  expect(rule.room(158, 2, 9)).toBe(21);
  expect(rule.room(158, 3, 9)).toBe(0);
  const state = ram.slice();
  badges = 1;
  for (let i = 0; i < 30; i++) rule.apply(-10);
  expect(ram[gate]).toBe(7);
  expect(rule.room(158, 2, 9)).toBe(337);
  // El estado guardado incluye el código y una partida anterior sin medallas.
  badges = 0;
  ram.set(state);
  rule.apply(-10);
  expect(ram[gate]).toBe(3);
  expect(rule.room(158, 2, 9)).toBe(21);
  rule.apply(null);
  ram.set(state);
  rule.apply(null);
  expect(ram.slice(base - start, base - start + code.length)).toEqual(code);
  expect(rule.room(158, 2, 9)).toBeUndefined();
  expect(view.getUint32(follower, true)).toBe(MARK);
  // Nunca se sobrescribe código desconocido en una de las dos huellas.
  ram[gate + 4] ^= 1;
  rule.apply(-10);
  expect(ram[gate]).toBe(100);
});
