import { expect, test, vi } from 'vitest';
import { archives } from '../game';
import { archive, fakeRom } from '../test/fake-rom';
import { battleRule, loadTrainers } from './trainers';

const { data, teams, count } = archives.trainers;

/** De cada especie, cómo, con qué y en quién evoluciona. */
const evolution = (method: number, level: number, species: number) =>
  new Uint8Array(Uint16Array.of(method, level, species, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0).buffer);
const files = {
  [data]: archive(count, { 36: Uint8Array.of(0, 5, 0, 1) }),
  [teams]: archive(count, { 36: Uint8Array.of(30, 0, 7, 0, 664 & 0xff, 664 >> 8, 0, 0) }),
  // La 653 sube de nivel de noche (un método de la 6.ª) y la 25, con una piedra.
  [archives.evolutions]: archive(722, {
    ...Object.fromEntries(Array.from({ length: 722 }, (_, i) => [i, new Uint8Array(48)])),
    653: evolution(32, 16, 654),
    25: evolution(8, 83, 26),
  }),
};

test('los de la ROM, por su número, y de quién viene cada especie', async () => {
  const found = await loadTrainers(fakeRom(files).reader);
  expect(found?.teams).toHaveLength(count);
  expect(found?.teams[36]).toEqual({ trainerClass: 5, moves: false, mons: [{ species: 664, level: 7, form: 0 }] });
  expect([654, 26].map((s) => found?.previous.get(s))).toEqual([{ species: 653, level: 16 }, expect.objectContaining({ species: 25 })]);
});

test('si el combate de uno es doble, de su ficha; sin ella, no se sabe', async () => {
  const rule = battleRule(fakeRom({ [data]: archive(count, { 36: Uint8Array.of(0, 5, 0, 1), 88: Uint8Array.of(0, 5, 1, 2) }) }).reader);
  expect(rule(88)).toBeUndefined(); // se está leyendo
  await vi.waitFor(() => expect(rule(88)).toBe(1));
  for (const trainer of [36, 37, count]) rule(trainer);
  await vi.waitFor(() => expect([rule(36), rule(37), rule(count)]).toEqual([0, null, null]));
});

test('sin esos archivos, null', async () => {
  expect(await loadTrainers(fakeRom({ [data]: files[data] }).reader)).toBeNull();
});
