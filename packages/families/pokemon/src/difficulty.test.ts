import { expect, test } from 'vitest';
import { bossSources, extras, previousOf } from './difficulty';

const sources = bossSources({ BOSSES_ALONE: [9], REMATCHES: [], LINES: [[1, 2]], CIRCLES: [] });
const teams = [null, { mons: [{ species: 5, level: 20 }] }, { mons: [31, 7, 8, 5].map((species) => ({ species, level: 50 })) }];

test('los de más salen de los combates siguientes, en la forma que toca a su nivel y solo si se admiten', () => {
  const previous = new Map([
    [31, { species: 30, level: 36 }],
    [30, { species: 29, level: 16 }],
  ]);
  const all = (allowed: (species: number) => boolean) => extras(sources, teams, previous, 1, 'Harder', 6, allowed).map((m) => m.species);
  expect(all(() => true)).toEqual([30, 7, 8]);
  expect(all((species) => species !== 7)).toEqual([30, 8]);
});

test('la tabla de evoluciones: el nivel, donde el método lo guarda; si no cuadra, nada', async () => {
  const row = (...entries: number[][]) => {
    const words = new Uint16Array(21);
    entries.forEach((e, i) => words.set(e, i * 3));
    return new Uint8Array(words.buffer);
  };
  const files = [null, row([4, 16, 2]), row([8, 85, 3]), row()];
  const read = (last: number) => previousOf(async (species) => files[species] ?? null, last, new Set([4]));
  expect([...(await read(3))!]).toEqual([
    [2, { species: 1, level: 16 }],
    [3, { species: 2, level: 30 }],
  ]);
  expect(await read(4)).toBeNull();
  expect(await read(1)).toBeNull();
});
