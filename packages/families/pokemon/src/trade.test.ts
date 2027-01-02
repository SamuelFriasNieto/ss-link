import { describe, expect, test } from 'vitest';
import { isSoundPk4 } from './gen4/pk4';
import { isSoundPk5 } from './gen5/pk5';
import { decodeName6, encodeName6 } from './gen6/msg';
import { editPartyPk6, isSoundPk6 } from './gen6/pk6';
import { partyMon, rawPk4, rawPk5, rawPk6, type RawChange } from './testing';
import { parseTradeTrainer } from './trade';

test('el entrenador que llega de otro: solo lo conocido, y entero', () => {
  expect(parseTradeTrainer({ name: 'Lira', id: 7, female: true, extra: 1 })).toEqual({ name: 'Lira', id: 7, female: true });
  for (const bad of [null, 'Lira', { name: '', id: 7, female: true }, { name: 'x'.repeat(13), id: 7, female: true }]) expect(parseTradeTrainer(bad)).toBeNull();
  for (const bad of [{ name: 'a\u202eb' }, { id: -1 }, { id: 2 ** 32 }, { id: 1.5 }, { female: 1 }])
    expect(parseTradeTrainer({ name: 'Lira', id: 7, female: true, ...bad })).toBeNull();
});

const mon = partyMon({ pid: 9, nickname: 'Graveler', species: 75, level: 30, hp: 50, maxHp: 60, moves: [{ id: 33, pp: 35 }] });
const formats = [
  { name: 'PK4', isSound: isSoundPk4, raw: rawPk4, balls: 24 },
  { name: 'PK5', isSound: isSoundPk5, raw: rawPk5, balls: 25 },
];

describe.each(formats)('un Pokémon que se queda en la partida: $name', ({ isSound, raw, balls }) => {
  const sound = (change: RawChange = {}, more = {}) => isSound(raw({ ...mon, ...more }, change));

  test('tiene que estar entero', () => {
    expect(sound()).toBe(true);
    expect(sound({ ball: balls })).toBe(true);
    for (const bad of [{ language: 0 }, { language: 9 }, { ball: 0 }, { ball: balls + 1 }]) expect(sound(bad)).toBe(false);
    for (const bad of [{ level: 101 }, { level: 0 }, { hp: 61 }, { moves: [] }]) expect(sound({}, bad)).toBe(false);
    expect(sound({ trainerName: 'ABCDEFGH' })).toBe(false); // sin el final
    expect(sound({ trainerName: '' })).toBe(false);
  });

  test('ni a medio descifrar ni marcado como roto', () => {
    for (const flag of [1, 2, 4]) {
      const bytes = raw(mon);
      bytes[4] = flag;
      expect(isSound(bytes)).toBe(false);
    }
    expect(isSound(raw(mon).slice(0, 100))).toBe(false);
  });
});

test('una naturaleza que no existe, en la 5.ª generación', () => {
  const nature = (value: number) => isSoundPk5(rawPk5(mon, { edit: (data) => data.setUint8(0x41, value) }));
  expect(nature(24)).toBe(true);
  expect(nature(25)).toBe(false);
});

test('un movimiento que no existe en la 5.ª generación', () => {
  expect(isSoundPk5(rawPk5({ ...mon, moves: [{ id: 560, pp: 5 }] }))).toBe(false);
});

describe('un Pokémon que se queda en la partida: PK6', () => {
  const [LANGUAGE, BALL, TRAINER, NICKNAME, MOVE] = [0xe3, 0xdc, 0xb0, 0x40, 0x5a];
  const sound = (change: (data: DataView) => void = () => {}) =>
    isSoundPk6(
      editPartyPk6(rawPk6({ egg: false }), (data) => {
        data.setUint8(LANGUAGE, 7);
        data.setUint8(BALL, 4);
        data.setUint16(TRAINER, 65, true);
        change(data);
      })!,
    );

  test('tiene que estar entero', () => {
    expect(sound()).toBe(true);
    for (const language of [0, 6, 9]) expect(sound((data) => data.setUint8(LANGUAGE, language))).toBe(false);
    expect(sound((data) => data.setUint8(BALL, 25))).toBe(true);
    for (const ball of [0, 26]) expect(sound((data) => data.setUint8(BALL, ball))).toBe(false);
    for (const at of [TRAINER, NICKNAME]) {
      expect(sound((data) => data.setUint16(at, 0, true))).toBe(false); // vacío
      // Sin el final.
      expect(sound((data) => Array.from({ length: 13 }, (_, i) => data.setUint16(at + i * 2, 65, true)))).toBe(false);
    }
    expect(sound((data) => [0, 2, 4, 6].forEach((i) => data.setUint16(MOVE + i, 0, true)))).toBe(false);
  });

  test('ni a medio descifrar ni marcado como roto', () => {
    expect(sound((data) => data.setUint16(4, 1, true))).toBe(false);
    expect(isSoundPk6(rawPk6({ plainBattle: true }))).toBe(false);
  });
});

test('un nombre de la 6.ª generación ocupa todo su sitio, a ceros, y vuelve igual', () => {
  const name = encodeName6('Nidoran♂', 13);
  expect([name.length, name[7], name[8], name[12]]).toEqual([13, 0xe08e, 0, 0]);
  expect(decodeName6(name)).toBe('Nidoran♂');
  expect(encodeName6('x'.repeat(20), 13)[12]).toBe(0);
});
