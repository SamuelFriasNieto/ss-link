import { MemoryView } from '@ss-link/core';
import { expect, test } from 'vitest';
import { writeFakeFollowerCode } from '../test/fake-follower';
import { findGameCode } from './game-code';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
// Lo que hay de verdad en SoulSilver (España y Europa): los saltos (f000 …) cambian entre versiones.
const CREATE = [0xb510, 0xb086, 0x9c08, 0x9400, 0x9c09, 0x9401, 0x9c0a, 0x9402, 0x2400, 0x9403, 0x9404, 0x9405, 0xf000, 0xf803, 0xb006, 0xbd10];
const REMOVE = [0xb538, 0x1c04, 0xf000, 0xff36, 0x1c05, 0x1c20, 0xf001, 0xf80c, 0x0429, 0x0c09, 0xf7e2, 0xfb2e, 0x1c20, 0xf7ff, 0xffd8, 0xbd38];
const FIELD = [0x4804, 0x6800, 0x6840, 0x2800, 0xd101, 0x2000, 0x4770, 0x6940, 0x4770, 0x46c0];

const game = (parts: [number, number[]][]) => {
  const raw = new Uint8Array(MAIN.size);
  const dv = new DataView(raw.buffer);
  for (const [at, code] of parts) code.forEach((h, i) => dv.setUint16(at - MAIN.base + i * 2, h, true));
  return new MemoryView(MAIN, raw);
};
const pointer = (p: number) => [p & 0xffff, p >>> 16];
const parts = (shift = 0): [number, number[]][] => [
  [0x0203e324 + shift, [...FIELD, ...pointer(0x021d4198)]],
  [0x0205e294 + shift, CREATE],
  [0x0205e400 + shift, REMOVE],
];

test('encuentra las funciones y el puntero del mapa por su forma, estén donde estén', () => {
  expect(findGameCode(game(parts()))).toEqual({ create: 0x0205e294, remove: 0x0205e400, fieldPointer: 0x021d4198, follower: null });
  expect(findGameCode(game(parts(0x9f8)))).toEqual({ create: 0x0205ec8c, remove: 0x0205edf8, fieldPointer: 0x021d4198, follower: null });
});

test('con el código del Pokémon que sigue, también lo da; sin él, los amigos se ven igual (ADR 0049)', () => {
  const view = game(parts());
  writeFakeFollowerCode(
    (at, v) => view.raw.set([v & 0xff, v >> 8], at - MAIN.base),
    (at, v) => view.raw.set([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24], at - MAIN.base),
  );
  const code = findGameCode(view);
  expect(code).toMatchObject({ create: 0x0205e294, follower: { setParams: 0x02069ee8 } });
  expect(code?.follower?.sprite(74, 0, false)).toBe(503);
});

test.each([0, 1, 2])('si falta la función %i, no se usa ninguna', (missing) => {
  expect(findGameCode(game(parts().filter((_, i) => i !== missing)))).toBeNull();
});

test.each([0, 1, 2])('si la función %i aparece dos veces, no se sabe cuál es y no se usa ninguna', (twice) => {
  const [at, code] = parts()[twice];
  expect(findGameCode(game([...parts(), [at + 0x4000, code]]))).toBeNull();
});

test('si el puntero del mapa no señala a la memoria, no vale', () => {
  const [field, ...others] = parts();
  expect(findGameCode(game([[field[0], [...FIELD, ...pointer(0x04000000)]], ...others]))).toBeNull();
});
