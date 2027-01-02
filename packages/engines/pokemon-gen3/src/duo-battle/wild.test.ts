import { expect, test } from 'vitest';
import { FakeGame } from '../test/fake-game';
import { texts } from '../texts';
import { secondWild, wildSlots } from './wild';

const [TABLE, INFO, SLOTS] = [0x0860_0000, 0x0860_1000, 0x0860_2000];
const one = (species: number, min: number, max = min) => [min, max, species & 0xff, species >> 8];

function gameWith(grass: number[][], surf: number[][]) {
  const fake = new FakeGame().cartridge();
  fake.word(0x0800_0000 + fake.version.namedAt.wild, TABLE);
  fake.set(TABLE, new Uint8Array(60));
  fake.set(TABLE, [0, 16]);
  fake.set(TABLE + 20, [0, 17]);
  fake.set(TABLE + 40, [0xff, 0xff]);
  [grass, surf].forEach((list, i) => {
    fake.word(TABLE + 20 + 4 + i * 4, INFO + i * 8);
    fake.word(INFO + i * 8 + 4, SLOTS + i * 0x100);
    fake.set(SLOTS + i * 0x100, list.flat());
  });
  return { memory: fake.memory, region: 'main', version: fake.version, texts: texts.es };
}
const GRASS = Array.from({ length: 12 }, (_, i) => one(i === 0 ? 288 : 290, i === 0 ? 2 : 3, i === 0 ? 4 : 3));
const SURF = Array.from({ length: 5 }, () => one(309, 20, 15));
const slots = wildSlots(gameWith(GRASS, SURF), 17);

test('lee las dos listas del mapa, y ninguna del que no tiene', () => {
  expect(slots.map((list) => list.length)).toEqual([12, 5]);
  expect([slots[0][0], slots[1][0]]).toEqual([
    { species: 288, min: 2, max: 4, chance: 20 },
    { species: 309, min: 15, max: 20, chance: 60 },
  ]);
  expect(wildSlots(gameWith(GRASS, SURF), 99)).toEqual([]);
});
test('sale de la misma lista que el primero, con sus probabilidades y sus niveles', () => {
  const rolls =
    (...values: number[]) =>
    () =>
      values.shift()!;
  expect(secondWild(slots, { species: 290, level: 3 }, rolls(0.19, 0.99))).toEqual({ species: 288, level: 4 });
  expect(secondWild(slots, { species: 288, level: 2 }, rolls(0.21, 0))).toEqual({ species: 290, level: 3 });
  expect(secondWild(slots, { species: 309, level: 18 }, rolls(0.5, 0))).toEqual({ species: 309, level: 15 });
});
test('uno que no está en la tabla no tiene segundo', () => {
  expect(secondWild(slots, { species: 288, level: 5 }, Math.random)).toBeNull();
  expect(secondWild(slots, { species: 1, level: 3 }, Math.random)).toBeNull();
});
