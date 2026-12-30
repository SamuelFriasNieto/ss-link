import { expect, test } from 'vitest';
import { parseTeam, spareFor, type TrainerTeam } from './trainers';

const hex = (text: string) => Uint8Array.from(text.match(/../g)!, (h) => parseInt(h, 16));
const team = (trainerClass: number, ...mons: [number, number][]): TrainerTeam => ({ trainerClass, mons: mons.map(([species, level]) => ({ species, level })) });

test('lee los equipos tal como están en la ROM', () => {
  // Joven Chano y un líder con sus movimientos elegidos, de SoulSilver España.
  expect(parseTeam(hex('0002000100000000000000000100000000000000'), hex('0000040013000000'), 8)).toEqual(team(2, [19, 4]));
  expect(
    parseTeam(hex('0342000200000000000000000300000000000000').with(0, 1), hex('320009001000000021001c0000000000' + '32000d00110000002100630110000000'), 8),
  ).toEqual(team(0x42, [16, 9], [17, 13]));
});

test('en Diamante los Pokémon no llevan el sello: ocupan 6, 14, 8 o 16 bytes', () => {
  expect(parseTeam(Uint8Array.of(0, 3, 0, 2), hex('000005008c01' + '00000600930100000000'), 6)).toEqual(team(3, [396, 5], [403, 6]));
  // Roco, con sus movimientos.
  expect(parseTeam(Uint8Array.of(1, 62, 0, 2), hex('00000c004a0058006f009d00ae01' + '00000c005f0067006f0058009d000000'), 6)).toEqual(
    team(62, [74, 12], [95, 12]),
  );
  expect(parseTeam(Uint8Array.of(2, 3, 0, 2), hex('000005008c011100' + '0000060093011100'), 6)).toEqual(team(3, [396, 5], [403, 6]));
  expect(parseTeam(Uint8Array.of(3, 3, 0, 1), hex('000005008c0111000100020003000400'), 6)).toEqual(team(3, [396, 5]));
});

test('un equipo cortado no vale', () => {
  expect(parseTeam(hex('00020002'), hex('0000040013000000'), 8)).toBeNull();
});

test('el segundo es de otra especie, del nivel más cercano y de alguien de su clase', () => {
  expect(spareFor([null, team(2, [19, 4]), team(2, [19, 4], [16, 9]), team(2, [21, 5]), team(7, [10, 4])], 1)).toEqual({ trainer: 3, slot: 0 });
});

test('si nadie de su clase lleva otra especie, de cualquiera', () => {
  expect(spareFor([null, team(2, [19, 4]), team(2, [19, 9]), team(7, [10, 30], [11, 6])], 1)).toEqual({ trainer: 3, slot: 1 });
  expect(spareFor([null, team(2, [19, 4])], 1)).toBeNull();
});
