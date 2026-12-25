import { isUnavailable } from '@ss-link/core';
import { BATTLE, encodePartyPk5, OVERWORLD, PARTY_CARE, type PartyMon, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, expect, test, vi } from 'vitest';
import { playOn } from './test/fake-game';
import { CODE, FakeMap } from './test/fake-map';
import { archive, fakeRom } from './test/fake-rom';
import { loadVersions } from './versions';

const [CONTROL, SAVE] = [0x0221b598, 0x0221bb6c];
const PARTY = SAVE + 0x18e00;
/** Los datos de un movimiento: los PP base, en el quinto byte. */
const move = (pp: number) => Uint8Array.from({ length: 36 }, (_, i) => (i === 5 ? pp : 0));
const ROM_FILE = fakeRom({ 'a/0/2/1': archive(560, { 33: move(35) }) }).reader;

const fine = partyMon({ generation: 5, pid: 7, nickname: 'Tepig', species: 498, level: 5, hp: 20, maxHp: 20, moves: [{ id: 33, pp: 35 }] });
let game: FakeMap;
const setTeam = (...team: PartyMon[]) => {
  game.w(PARTY, 6);
  game.w(PARTY + 4, team.length);
  team.forEach((m, i) => game.raw.set(encodePartyPk5(m), PARTY + 8 + i * PK5_PARTY_SIZE - 0x02000000));
};
const open = (rom: typeof ROM_FILE | null = ROM_FILE) => {
  const capabilities = playOn(game.memory, rom);
  const care = capabilities.get(PARTY_CARE);
  const overworld = capabilities.get(OVERWORLD);
  if (isUnavailable(care) || isUnavailable(overworld)) throw new Error('no están');
  return { care, overworld, capabilities };
};

beforeEach(() => {
  game = new FakeMap();
  game.enter(317, 787, 725);
  game.w(loadVersions()[0].savePointer, CONTROL);
  game.w(CONTROL + 0x98, SAVE);
});

test('lo cura el juego, con su función y el equipo de la partida', () => {
  setTeam({ ...fine, hp: 3 });
  const { care } = open();
  expect(care.blocked()).toBeNull();
  expect(care.heal()).toBe('started');
  expect(care.healing()).toBe(true);
  game.tick();
  expect(game.healed).toEqual([PARTY]);
  expect(care.healing()).toBe(false);
});

test('en plena forma no hay nada que curar; con un PP gastado, sí', async () => {
  setTeam(fine);
  const { care } = open();
  care.blocked(); // los PP base se leen de la ROM al mirarlos
  await vi.waitFor(() => expect(care.blocked()).toBe('healthy'));
  setTeam({ ...fine, moves: [{ id: 33, pp: 34 }] });
  expect(care.blocked()).toBeNull();
});

test('sin la ROM, los PP no se saben: se puede curar', () => {
  setTeam(fine);
  expect(open(null).care.blocked()).toBeNull();
});

test('con un diálogo o sin mapa en marcha, no', () => {
  setTeam({ ...fine, hp: 3 });
  const { care } = open();
  game.event(true);
  expect(care.heal()).toBe('not-on-field');
  game.event(false);
  game.leave();
  expect(care.heal()).toBe('not-on-field');
});

test('en un combate, no', () => {
  setTeam({ ...fine, hp: 3 });
  const { care, capabilities } = open();
  capabilities.provide(BATTLE, { read: () => ({ kind: 'wild', foes: [], source: 'engine' }) }, 'engine');
  expect(care.heal()).toBe('battle');
});

test('si la función no aparece, en esta versión no se sabe', () => {
  setTeam({ ...fine, hp: 3 });
  game.w(CODE.heal, 0);
  expect(open().care.heal()).toBe('unsupported');
});

test('mientras el juego pone a un amigo en el mapa, hay que volver a pedirlo', () => {
  setTeam({ ...fine, hp: 3 });
  const { care, overworld } = open();
  const ana = { world: 'unova', mapId: 317, x: 786, y: 725, outdoors: true, facing: 'down', look: 'girl', pace: 'walk' } as const;
  overworld.show(new Map([['ana', ana]]));
  expect(care.heal()).toBe('busy');
  game.tick();
  expect(care.heal()).toBe('started');
  game.tick();
  expect(overworld.show(new Map([['ana', ana]]))).toEqual(['ana']);
  expect(game.healed).toEqual([PARTY]);
});
