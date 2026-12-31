import { unavailable } from '@ss-link/core';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { describeBattle, describeGame, describeItems } from './report';

const chikorita = partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 9, hp: 17, maxHp: 28 });

describe('describeGame', () => {
  test('el mapa, la casilla y el equipo que lee el motor', () => {
    expect(describeGame({ world: 'johto', mapId: 60, x: 695, y: 399 }, { mons: [chikorita], source: 'engine' })).toBe(
      'mapa 60 (johto) · X 695 · Y 399 | equipo: CHIKORITA (Chikorita) Nv. 9 PS 17/28',
    );
  });

  test('dice si el equipo se ha encontrado buscando en la memoria, y los huevos', () => {
    const egg = partyMon({ pid: 2, species: 175, nickname: 'HUEVO', level: 1, hp: 10, maxHp: 10, egg: true });
    expect(describeGame({ world: 'johto', mapId: 1, x: 2, y: 3 }, { mons: [chikorita, egg], source: 'scan' })).toBe(
      'mapa 1 (johto) · X 2 · Y 3 | equipo (buscado en la memoria): CHIKORITA (Chikorita) Nv. 9 PS 17/28, huevo',
    );
  });

  test('lo que no está, con su motivo', () => {
    expect(describeGame(unavailable('La partida aún no ha empezado'), unavailable('Todavía no hay equipo'))).toBe(
      'posición: La partida aún no ha empezado | equipo: Todavía no hay equipo',
    );
  });

  test('sin la capacidad', () => {
    expect(describeGame(null, null)).toBe('posición: no hay quien la lea | equipo: no hay quien lo lea');
  });
});

describe('describeBattle', () => {
  const bellsprout = partyMon({ pid: 7, species: 69, nickname: 'BELLSPROUT', level: 3, hp: 16, maxHp: 16 });

  test('un entrenador: su nombre, su equipo y, entre corchetes, quién está en el campo', () => {
    const battle = { kind: 'trainer' as const, foes: [{ trainer: 'NICO', mons: [bellsprout, chikorita], active: [1] }], source: 'engine' as const };
    expect(describeBattle(battle)).toBe('combate contra entrenador: NICO: BELLSPROUT Nv. 3 PS 16/16, [CHIKORITA Nv. 9 PS 17/28]');
  });

  test('un salvaje, buscado en la memoria; y un bando sin nombre', () => {
    const battle = { kind: 'wild' as const, foes: [{ trainer: null, mons: [bellsprout], active: [0] }], source: 'scan' as const };
    expect(describeBattle(battle)).toBe('combate contra salvaje (buscado en la memoria): [BELLSPROUT Nv. 3 PS 16/16]');
  });

  // #127: lo que enseña «Tu equipo» en combate.
  test('con tu bando, al final y del mismo modo', () => {
    const battle = {
      kind: 'wild' as const,
      foes: [{ trainer: null, mons: [bellsprout], active: [0] }],
      player: { trainer: null, mons: [bellsprout, chikorita], active: [1] },
      source: 'engine' as const,
    };
    expect(describeBattle(battle)).toBe('combate contra salvaje: [BELLSPROUT Nv. 3 PS 16/16] | tú: BELLSPROUT Nv. 3 PS 16/16, [CHIKORITA Nv. 9 PS 17/28]');
  });

  test('sin combate o sin la capacidad', () => {
    expect(describeBattle(unavailable('No hay combate'))).toBe('combate: No hay combate');
    expect(describeBattle(null)).toBe('combate: no hay quien lo lea');
  });
});

test('los objetos del mapa: de qué clase, dónde y si ya están cogidos', () => {
  const names = (n: number) => (n === 17 ? 'Poción' : undefined);
  expect(
    describeItems(
      [
        { kind: 'ball', item: 17, count: 1, taken: true, x: 3, y: 4 },
        { kind: 'gift', item: 92, count: 2, taken: false, x: null, y: null },
      ],
      names,
    ),
  ).toBe('objetos: [cogido] suelo Poción (3, 4) · regalo #92 x2');
  expect(describeItems([], names)).toBe('objetos: ninguno');
  expect(describeItems({ unavailable: true, reason: 'No hay mapa' }, names)).toBe('objetos: No hay mapa');
  expect(describeItems(null, names)).toBe('objetos: no hay quien los lea');
});
