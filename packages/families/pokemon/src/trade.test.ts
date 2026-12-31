import { expect, test } from 'vitest';
import { isSoundPk4 } from './gen4/pk4';
import { partyMon, rawPk4 } from './testing';
import { parseTradeTrainer } from './trade';

test('el entrenador que llega de otro: solo lo conocido, y entero', () => {
  expect(parseTradeTrainer({ name: 'Lira', id: 7, female: true, extra: 1 })).toEqual({ name: 'Lira', id: 7, female: true });
  for (const bad of [null, 'Lira', { name: '', id: 7, female: true }, { name: 'x'.repeat(13), id: 7, female: true }]) expect(parseTradeTrainer(bad)).toBeNull();
  for (const bad of [{ name: 'a\u202eb' }, { id: -1 }, { id: 2 ** 32 }, { id: 1.5 }, { female: 1 }])
    expect(parseTradeTrainer({ name: 'Lira', id: 7, female: true, ...bad })).toBeNull();
});

const mon = partyMon({ pid: 9, nickname: 'Graveler', species: 75, level: 30, hp: 50, maxHp: 60, moves: [{ id: 33, pp: 35 }] });
const sound = (change: Parameters<typeof rawPk4>[1] = {}, more = {}) => rawPk4({ ...mon, ...more }, change);

test('un Pokémon que se queda en la partida tiene que estar entero', () => {
  expect(isSoundPk4(sound())).toBe(true);
  expect(isSoundPk4(sound({ language: 0 }))).toBe(false);
  expect(isSoundPk4(sound({ language: 9 }))).toBe(false);
  expect(isSoundPk4(sound({ ball: 0 }))).toBe(false);
  expect(isSoundPk4(sound({ ball: 25 }))).toBe(false);
  expect(isSoundPk4(sound({}, { level: 101 }))).toBe(false);
  expect(isSoundPk4(sound({}, { level: 0 }))).toBe(false);
  expect(isSoundPk4(sound({}, { hp: 61 }))).toBe(false);
  expect(isSoundPk4(sound({}, { moves: [] }))).toBe(false);
  expect(isSoundPk4(sound({ trainerName: 'ABCDEFGH' }))).toBe(false); // sin el final
  expect(isSoundPk4(sound({ trainerName: '' }))).toBe(false);
});

test('ni a medio descifrar ni marcado como roto', () => {
  for (const flag of [1, 2, 4]) {
    const raw = sound();
    raw[4] = flag;
    expect(isSoundPk4(raw)).toBe(false);
  }
  expect(isSoundPk4(sound().slice(0, 100))).toBe(false);
});
