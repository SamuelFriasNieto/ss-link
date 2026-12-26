import { narcFile } from '@ss-link/system-nds/testing';
import { expect, test } from 'vitest';
import { fakeRom } from '../test/fake-rom';
import { loadTeams, parseTeam, spareFor, type TrainerTeam } from './trainers';

/** Un Pokémon de un entrenador, con lo que lleve detrás. */
const mon = (species: number, level: number, form = 0, rest: number[] = []) => [30, 0, level, 0, species & 0xff, species >> 8, form, 0, ...rest];
const team = (trainerClass: number, ...mons: [number, number][]): TrainerTeam => ({ trainerClass, moves: false, mons: mons.map(([species, level]) => ({ species, level, form: 0 })) });

test('un equipo, lleve o no objetos y movimientos', () => {
  const plain = Uint8Array.from([...mon(498, 5), ...mon(585, 7, 2)]);
  expect(parseTeam(Uint8Array.of(0, 37, 0, 2), plain)).toEqual({ trainerClass: 37, moves: false, mons: [{ species: 498, level: 5, form: 0 }, { species: 585, level: 7, form: 2 }] });
  const full = Uint8Array.from([...mon(498, 5, 0, Array(10).fill(9)), ...mon(504, 6, 0, Array(10).fill(9))]);
  const both = parseTeam(Uint8Array.of(3, 37, 0, 2), full);
  expect([both?.moves, both?.mons.map((m) => m.species)]).toEqual([true, [498, 504]]);
  expect(parseTeam(Uint8Array.of(3, 37, 0, 2), plain)).toBeNull();
});

test('los de la ROM, por su número', async () => {
  const [data, teams] = [narcFile([new Uint8Array(16), Uint8Array.of(0, 5, 0, 1)]), narcFile([new Uint8Array(0), Uint8Array.from(mon(504, 7))])];
  expect((await loadTeams(fakeRom({ 'a/0/9/2': data, 'a/0/9/3': teams }).reader))?.[1]).toEqual(team(5, [504, 7]));
  expect(await loadTeams(fakeRom({ 'a/0/9/2': data }).reader)).toBeNull();
});

test('el prestado: de la misma clase y de otra especie, el de nivel más cercano', () => {
  const teams = [null, team(5, [504, 7]), team(5, [504, 8], [506, 12]), team(5, [519, 20]), team(9, [509, 7])];
  expect(spareFor(teams, 1)).toEqual({ trainer: 2, slot: 1 });
  expect(spareFor(teams, 4)).toEqual({ trainer: 1, slot: 0 });
  expect(spareFor(teams, 0)).toBeNull();
});
