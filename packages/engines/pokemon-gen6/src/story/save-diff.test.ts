import { expect, test } from 'vitest';
import { FakeStory } from '../test/fake-story';
import { compareSaves } from './save-diff';

const says = (given: Uint8Array, changes: Parameters<typeof compareSaves>[2] = []) =>
  compareSaves(new FakeStory().file(), given, changes).map((c) => `${c.expected ? '' : 'NO '}${c.what}`);

test('dos partidas iguales no cambian en nada', () => {
  expect(says(new FakeStory().file())).toEqual([]);
});

test('dice qué medalla, marca, entrenador, variable y objeto cambia, y si se esperaba', () => {
  const given = new FakeStory().badge(0).flag(617).trainer(39).variable(16610, 1).item(0xbc0, 0, 410).item(0xe68, 3, 149, 2).file();
  const all = [
    'medalla 0: 0 → 1',
    'marca 617: 0 → 1',
    'marca 1779 (entrenador 39): 0 → 1',
    'variable 16610: 0 → 1',
    'objeto 410 (MT y MO): 0 → 1',
    'objeto 149 (bayas): 0 → 2',
  ];
  expect(says(given)).toEqual(all.map((what) => `NO ${what}`));
  expect(says(given, [{ badge: { bit: 0 }, set: [617], gym: [39], vars: [[16610, 1]], tm: { item: 410 }, bonus: [{ item: 149, quantity: 2 }] }])).toEqual(all);
});

test('otra cantidad u otro valor no es lo que se esperaba', () => {
  const given = new FakeStory().variable(16610, 2).item(0xe68, 0, 149, 3).file();
  expect(says(given, [{ vars: [[16610, 1]], bonus: [{ item: 149, quantity: 2 }] }])).toEqual(['NO variable 16610: 0 → 2', 'NO objeto 149 (bayas): 0 → 3']);
});

test('lo demás de esos bloques y de la partida, por su sitio, y un bloque con la suma mal', () => {
  const given = new FakeStory().file();
  given[0x4208] = 5; // el dinero, sin rehacer la suma
  given[0x1c00] = 1;
  expect(says(given)).toEqual(['NO la suma del bloque 11 no cuadra', 'NO 0x1c00', 'NO 0x4208']);
});

test('lo que el juego cambia él solo en cada guardado no cuenta', () => {
  const given = new FakeStory().file();
  for (const at of [0x120c, 0x1401, 0x140a, 0x1807, 0x65400, 0x65403]) given[at] ^= 1;
  expect(says(given)).toEqual([]);
});

test('sin una partida entera no compara', () => {
  expect(() => compareSaves(new FakeStory().file(), new Uint8Array(0x65600), [])).toThrow(/entera/);
});

test('de un líder con escena en la puerta, la marca de que le falta también se espera', () => {
  const given = new FakeStory().badge(6).trainer(25).file();
  expect(says(given, [{ badge: { bit: 6 }, exit: { leader: 25 } }])).toEqual(['medalla 6: 0 → 1', 'marca 1765 (entrenador 25): 0 → 1']);
});

test('un objeto que se lleva el jefe también se espera', () => {
  const before = new FakeStory().item(0xa40, 0, 751).file();
  const after = new FakeStory().item(0xa40, 0, 771).file();
  const changes = (given: Parameters<typeof compareSaves>[2]) => compareSaves(before, after, given).map((c) => c.expected);
  expect(changes([{ take: [751], items: [{ item: 771 }] }])).toEqual([true, true]);
  expect(changes([{ items: [{ item: 771 }] }])).toEqual([false, true]);
});
