import { expect, test } from 'vitest';
import { aheadOf, seatOf } from './league';

const [MALVA, NARCISO, TILEO, DRACENA, DIANTA] = ['league-malva', 'league-siebold', 'league-wikstrom', 'league-drasna', 'league-diantha'];
const at = (map: number, ...flags: number[]) => aheadOf(map, (id) => flags.includes(id));

test('cada miembro, por su número: retan de uno en uno', () => {
  expect([269, 271, 187, 270, 276].map((id) => seatOf([id]))).toEqual([MALVA, NARCISO, TILEO, DRACENA, DIANTA]);
  expect(seatOf([573])).toBeUndefined();
  expect(seatOf([269, 271])).toBeUndefined();
});

test('en la Liga, el Alto Mando que falte en este intento, en cualquier orden, y siempre Dianta', () => {
  expect(at(245)).toEqual([MALVA, NARCISO, TILEO, DRACENA, DIANTA]);
  expect(at(246, 376, 378)).toEqual([MALVA, TILEO, DIANTA]);
  expect(at(256, 375, 376, 377, 378)).toEqual([DIANTA]);
});

test('fuera, y ya en el Salón de la Fama, ninguno', () => {
  expect([244, 257, 0].map((map) => at(map))).toEqual([[], [], []]);
});
