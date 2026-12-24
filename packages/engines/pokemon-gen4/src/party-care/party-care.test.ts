import { fingerprint } from '@ss-link/system-nds';
import { MemoryView } from '@ss-link/core';
import { emptyPartyPk4, encodePartyPk4, type PartyMon, PK4_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { GameCall } from '../overworld/game-call';
import { HEAL_PARTY } from './heal-code';
import { GamePartyCare } from './party-care';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const HEAL_AT = 0x02090c1c;
/** El principio de la función en la ROM de Diamante y de Perla (España): como la de HG/SS, con los números de los datos de un Pokémon uno antes. */
const HEAL_DP =
  'b5f0 b083 9000 f7e6 fc31 2700 9001 2800 dd30 267f 9800 1c39 f7e6 fc2a 21ab 2200 1c05 f7e2 f82b 2800 d020 1c28 21a3 2200 f7e2 f824 9002 1c28 21a2 aa02 f7e2 fb58 2000 9002 1c28 219f aa02';
const PARTY = 0x0227c284;
const PLAYER_TASK = 0x023bc100;

const hurt = partyMon({ pid: 1, species: 155, nickname: 'Poto', level: 16, hp: 22, maxHp: 45, moves: [{ id: 33, pp: 35 }] });
const fine = { ...hurt, hp: 45 };
const BASE_PP: Record<number, number> = { 33: 35 };

function world({ code = HEAL_PARTY[0].print, mons = [hurt] }: { code?: string | null; mons?: (Uint8Array | PartyMon)[] } = {}) {
  const raw = new Uint8Array(MAIN.size);
  const dv = new DataView(raw.buffer);
  if (code) fingerprint(code).forEach((h, i) => dv.setUint16(HEAL_AT - MAIN.base + i * 2, h ?? 0, true));
  dv.setUint32(PARTY - MAIN.base, 6, true);
  dv.setUint32(PARTY - MAIN.base + 4, mons.length, true);
  for (let i = 0; i < 6; i++) {
    const m = mons[i];
    const bytes = m === undefined ? emptyPartyPk4() : m instanceof Uint8Array ? m : encodePartyPk4(m);
    raw.set(bytes, PARTY - MAIN.base + 8 + i * PK4_PARTY_SIZE);
  }
  const state = {
    field: { busy: false, playerTask: PLAYER_TASK } as { busy: boolean; playerTask: number } | null,
    fighting: false,
    basePp: (id: number): number | null => BASE_PP[id] ?? null,
    calls: [] as { task: number; call: GameCall }[],
    callerBusy: false,
  };
  const caller = {
    start(task: number, call: GameCall) {
      if (state.callerBusy) return false;
      state.calls.push({ task, call });
      state.callerBusy = true;
      return true;
    },
    running: () => state.callerBusy,
  };
  const care = new GamePartyCare({
    read: (address, length) => {
      const off = address - MAIN.base;
      return off >= 0 && off + length <= raw.length ? new MemoryView({ ...MAIN, base: address, size: length }, raw.subarray(off, off + length)) : null;
    },
    field: () => state.field,
    caller,
    party: () => PARTY,
    fighting: () => state.fighting,
    basePp: (id) => state.basePp(id),
  });
  /** El juego avanza: hace la llamada pendiente. */
  const tick = () => (state.callerBusy = false);
  /** El juego deja ese hueco a medio descifrar: el PID sigue, lo demás no cuadra. */
  const scramble = (slot: number) => raw.fill(3, PARTY - MAIN.base + 8 + slot * PK4_PARTY_SIZE + 8, PARTY - MAIN.base + 8 + (slot + 1) * PK4_PARTY_SIZE);
  return { care, state, tick, scramble };
}

describe('curar el equipo con la función del propio juego (ADR 0063)', () => {
  test('con alguien herido y el mapa libre, se puede; el juego cura al avanzar', () => {
    const { care, state, tick } = world();
    expect(care.blocked()).toBeNull();
    expect(care.heal()).toBe('started');
    expect(state.calls).toEqual([{ task: PLAYER_TASK, call: { func: HEAL_AT, args: [PARTY] } }]);
    expect(care.healing()).toBe(true);
    tick();
    expect(care.healing()).toBe(false);
  });

  test('con una cura a medias no se pide otra', () => {
    const { care, state } = world();
    care.heal();
    expect(care.heal()).toBe('started');
    expect(state.calls).toHaveLength(1);
  });

  test('si la app está pidiendo otra cosa al juego, hay que volver a pedirlo', () => {
    const { care, state, tick } = world();
    state.callerBusy = true;
    expect(care.heal()).toBe('busy');
    expect(state.calls).toEqual([]);
    expect(care.healing()).toBe(false);
    tick();
    expect(care.heal()).toBe('started');
  });

  test('en un combate, no', () => {
    const { care, state } = world();
    state.fighting = true;
    expect(care.blocked()).toBe('battle');
    expect(care.heal()).toBe('battle');
    expect(state.calls).toEqual([]);
  });

  test('sin el mapa en marcha, o con un menú, un diálogo o una escena, no', () => {
    const { care, state } = world();
    state.field = null;
    expect(care.blocked()).toBe('not-on-field');
    state.field = { busy: true, playerTask: PLAYER_TASK };
    expect(care.blocked()).toBe('not-on-field');
    expect(care.heal()).toBe('not-on-field');
    expect(state.calls).toEqual([]);
  });

  test('si la función del juego no aparece, en esta versión no se sabe', () => {
    const { care } = world({ code: null });
    expect(care.blocked()).toBe('unsupported');
    expect(care.heal()).toBe('unsupported');
  });

  test('en Diamante y Perla, donde los datos de un Pokémon llevan otros números, también la encuentra', () => {
    const { care, state } = world({ code: HEAL_DP });
    expect(care.heal()).toBe('started');
    expect(state.calls).toEqual([{ task: PLAYER_TASK, call: { func: HEAL_AT, args: [PARTY] } }]);
  });

  test('en plena forma no hay nada que curar', () => {
    const { care, state } = world({ mons: [fine] });
    expect(care.blocked()).toBe('healthy');
    expect(care.heal()).toBe('healthy');
    expect(state.calls).toEqual([]);
  });

  test('con un PP gastado sí hay algo que curar', () => {
    const { care } = world({ mons: [{ ...fine, moves: [{ id: 33, pp: 34 }] }] });
    expect(care.blocked()).toBeNull();
  });

  test('sin saber los PP base de sus movimientos, se puede curar: mejor de más que un botón que no deja', () => {
    const { care, state } = world({ mons: [fine] });
    state.basePp = () => null;
    expect(care.blocked()).toBeNull();
  });

  test('un Pokémon que el juego tiene a medio descifrar no se da por curado', () => {
    const { care } = world({ mons: [fine, new Uint8Array(PK4_PARTY_SIZE).fill(3)] });
    expect(care.blocked()).toBeNull();
  });

  // Comprobado con HeartGold EU: el juego tiene un Pokémon del equipo descifrado una lectura de cada dos, en el mapa.
  test('un Pokémon que el juego tiene a medio descifrar cuenta como en la lectura anterior', () => {
    const { care, scramble } = world({ mons: [fine, { ...fine, pid: 2 }] });
    expect(care.blocked()).toBe('healthy');
    scramble(1);
    expect(care.blocked()).toBe('healthy');
  });

  test('sin equipo, no hay nada que curar', () => {
    const { care } = world({ mons: [] });
    expect(care.blocked()).toBe('healthy');
  });
});
