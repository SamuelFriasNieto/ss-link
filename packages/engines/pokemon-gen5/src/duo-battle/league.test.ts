import { expect, test } from 'vitest';
import { LEAGUE } from '../games/bw/league';
import { aheadOf, seatOf } from './league';

const [ANIS, AZA, LOTTO, CATLEYA] = ['league-shauntal', 'league-grimsley', 'league-marshal', 'league-caitlin'];
const at = (map: number, flags: number[] = [], n = 0, busy = false) =>
  aheadOf(LEAGUE, { map, busy, flag: (id) => flags.includes(id), variable: (id) => (id === 0x40b6 ? n : 0) });

test('cada miembro, por su número normal o de revancha; N es el mismo en los dos juegos', () => {
  expect(seatOf(LEAGUE, [228])).toBe(ANIS);
  expect(seatOf(LEAGUE, [563])).toBe(ANIS);
  expect([586, 587].map((n) => seatOf(LEAGUE, [n]))).toEqual(['league-n', 'league-n']);
  expect(seatOf(LEAGUE, [501])).toBeUndefined();
  expect(seatOf(LEAGUE, [228, 229])).toBeUndefined();
});

test('la primera vez, el Alto Mando en cualquier orden, y después N y Ghechis', () => {
  expect(at(317)).toEqual([]);
  expect(at(137)).toEqual([ANIS, AZA, LOTTO, CATLEYA, 'league-n', 'league-ghetsis']);
  expect(at(137, [2411, 2409])).toEqual([AZA, CATLEYA, 'league-n', 'league-ghetsis']);
  expect(at(278, [2409, 2410, 2411, 2412], 3)).toEqual(['league-n', 'league-ghetsis']);
  expect(at(278, [2409, 2410, 2411, 2412], 5)).toEqual(['league-ghetsis']);
});

test('tras ganarla, el del final es Mirto', () => {
  expect(at(143, [2400, 2409], 5)).toEqual([AZA, LOTTO, CATLEYA, 'league-alder']);
});

test('la marca del Alto Mando se pone antes del combate: hasta quedar libre en su sala, sigue por delante', () => {
  expect(at(140, [2409], 0, true)).toContain(ANIS);
  expect(at(140, [2409])).not.toContain(ANIS);
  expect(at(141, [2409], 0, true)).not.toContain(ANIS);
});
