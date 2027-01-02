import { expect, test } from 'vitest';
import { isBoss } from './difficulty';
import { aheadOf, seatOf } from './league';

test('cada miembro tiene su asiento, y los demás entrenadores, ninguno', () => {
  expect([261, 264, 335].map((id) => seatOf([id]))).toEqual(['league-sidney', 'league-drake', 'league-wallace']);
  expect([seatOf([318]), seatOf([261, 262])]).toEqual([undefined, undefined]);
});

test('dentro de la Liga, los que quedan; fuera, ninguno', () => {
  const beaten =
    (...ids: number[]) =>
    (id: number) =>
      ids.includes(id);
  expect(aheadOf(0x1000, beaten())).toHaveLength(5);
  expect(aheadOf(0x1005, beaten(0x4fb, 0x4fc))).toEqual(['league-glacia', 'league-drake', 'league-wallace']);
  expect(aheadOf(0x1009, beaten(0x4fb, 0x4fc, 0x4fd, 0x4fe))).toEqual(['league-wallace']);
  expect(aheadOf(0x000f, beaten())).toEqual([]);
});

test('los jefes son los líderes, la Liga, los rivales y los jefes de los equipos', () => {
  expect([265, 272, 261, 335, 523, 601, 34, 804].map(isBoss)).toEqual(new Array(8).fill(true));
  expect([318, 615].map(isBoss)).toEqual([false, false]);
});
