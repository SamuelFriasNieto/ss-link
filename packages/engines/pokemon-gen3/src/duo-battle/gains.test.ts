import { expect, test } from 'vitest';
import { type Fallen, type Fighter, gainsOf } from './gains';

const mon = (more: Partial<Fighter> = {}): Fighter => ({
  slot: null,
  able: true,
  level: 20,
  item: 0,
  traded: false,
  room: 1e6,
  evs: [0, 0, 0, 0, 0, 0],
  ...more,
});
/** Da 70 × 10 / 7 = 100, y la mitad más por ser de un entrenador. */
const fallen = (sent: number, alive = 0b11_1111): Fallen => ({ species: 1, level: 10, sent, alive, last: false, battler: 1 });
const give = () => ({ exp: 70, evs: [0, 2, 0, 0, 0, 0] });
const exps = (list: Fallen[], team: Fighter[], percent = 0) => gainsOf(list, team, give, { percent, trainer: true }).map(({ exp }) => exp);
const [EXP_SHARE, LUCKY_EGG, MACHO_BRACE] = [182, 197, 181];

test('cobra quien ha luchado, partiendo también con los de la pareja', () => {
  const team = [mon({ slot: 0 }), mon({ slot: 1 }), mon()];
  expect(exps([fallen(0b1)], team)).toEqual([150, 0, 0]);
  expect(exps([fallen(0b1001)], team)).toEqual([75, 0, 0]);
  expect(exps([fallen(0b1000)], team)).toEqual([0, 0, 0]);
});

test('los salvajes dan lo justo', () => {
  const [{ exp }] = gainsOf([fallen(0b1)], [mon({ slot: 0 })], give, { percent: 0, trainer: false });
  expect(exp).toBe(100);
});

test('quien cae antes que el rival no cobra, ni cuenta al partir', () => {
  const team = [mon({ slot: 0 }), mon({ slot: 1 })];
  expect(exps([fallen(0b11, 0b10)], team)).toEqual([0, 150]);
});

test('con el reparto cobran los demás, también si solo ha luchado la pareja', () => {
  const team = [mon({ slot: 0 }), mon(), mon({ able: false })];
  expect(exps([fallen(0b1)], team, 50)).toEqual([150, 75, 0]);
  expect(exps([fallen(0b1000)], team, 100)).toEqual([150, 150, 0]);
});

test('Repartir Experiencia se lleva la mitad, salvo si ya cobran todos', () => {
  const team = [mon({ slot: 0 }), mon({ item: EXP_SHARE })];
  expect(exps([fallen(0b1)], team)).toEqual([75, 75]);
  expect(exps([fallen(0b1)], team, 100)).toEqual([150, 150]);
});

test('el Huevo Suerte y los de otro entrenador ganan más', () => {
  expect(exps([fallen(0b1)], [mon({ slot: 0, item: LUCKY_EGG })])).toEqual([225]);
  expect(exps([fallen(0b1)], [mon({ slot: 0, traded: true })])).toEqual([225]);
});

test('nadie pasa de lo que le falta para el tope, sumando a todos los rivales', () => {
  const both = [fallen(0b1), fallen(0b1)];
  expect(exps(both, [mon({ slot: 0, room: 200 }), mon({ slot: 1, room: 0 }), mon({ level: 100 })], 100)).toEqual([200, 0, 0]);
});

test('el esfuerzo se suma hasta donde deja el juego', () => {
  const evs = (fighter: Partial<Fighter>) => gainsOf([fallen(0b1)], [mon({ slot: 0, ...fighter })], give, { percent: 0, trainer: true })[0].evs;
  expect(evs({})[1]).toBe(2);
  expect(evs({ item: MACHO_BRACE })[1]).toBe(4);
  expect(evs({ evs: [0, 254, 0, 0, 0, 0] })[1]).toBe(255);
  expect(evs({ evs: [255, 0, 254, 0, 0, 0] })[1]).toBe(1);
});
