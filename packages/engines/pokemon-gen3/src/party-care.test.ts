import { isUnavailable } from '@ss-link/core';
import { encodePartyPk3, OVERWORLD, PARTY_CARE, type PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, expect, test, vi } from 'vitest';
import { FakeCartridge } from './test/fake-cartridge';
import { sessionOf } from './test/fake-game';
import { FakeMap } from './test/fake-map';

const SCRATCH = 10;
const mon = (change: Partial<PartyMon> = {}) =>
  partyMon({ pid: 0x1234, species: 255, nickname: 'TORCHIC', level: 5, hp: 20, maxHp: 20, ability: 66, moves: [{ id: SCRATCH, pp: 35 }], ...change });
const poisoned = () => {
  const raw = encodePartyPk3(mon());
  raw[0x50] = 8;
  return raw;
};

let game: FakeMap;
const open = (change: (g: FakeMap) => void = () => {}) => {
  change(game);
  const rom = new FakeCartridge(game.version);
  rom.move(SCRATCH, [40, 0, 100, 35], 'Araña.');
  const { capabilities } = sessionOf(game, undefined, rom.rom).ctx;
  const [care, overworld] = [capabilities.get(PARTY_CARE), capabilities.get(OVERWORLD)];
  if (isUnavailable(care) || isUnavailable(overworld)) throw new Error('no está');
  return { care, overworld };
};

beforeEach(() => {
  game = new FakeMap();
  game.party([mon(), mon({ pid: 0x5678, hp: 3 })]);
});

test('lo cura el juego en el fotograma siguiente, con su función', () => {
  const { care } = open();
  expect(care.blocked()).toBeNull();
  expect(care.heal()).toBe('started');
  expect(care.healing()).toBe(true);
  game.step();
  expect(game.made).toEqual(['healParty']);
  expect(care.healing()).toBe(false);
});

test('en plena forma no hay nada que curar; con un PP gastado o envenenado, sí', async () => {
  game.party([mon()]);
  const { care } = open();
  await vi.waitFor(() => expect(care.blocked()).toBe('healthy'));
  game.party([mon({ moves: [{ id: SCRATCH, pp: 34 }] })]);
  expect(care.blocked()).toBeNull();
  game.party([poisoned()]);
  expect(care.blocked()).toBeNull();
});

test('con un menú, sin el mapa o en un combate, no', () => {
  const { care } = open();
  game.set(game.version.controlsLocked, [1]);
  expect(care.heal()).toBe('not-on-field');
  game.set(game.version.controlsLocked, [0]);
  game.word(game.version.main + 4, 0x0803_0001);
  expect(care.heal()).toBe('not-on-field');
  game.inBattle(true);
  expect(care.heal()).toBe('battle');
  expect(game.made).toEqual([]);
});

test('si el juego está con un amigo del mapa, hay que volver a pedirlo', () => {
  const { care, overworld } = open();
  const me = overworld.self();
  if (typeof me === 'string' || isUnavailable(me)) throw new Error('no hay mapa');
  overworld.show(new Map([['ana', { ...me, x: me.x + 1 }]]));
  expect(care.heal()).toBe('busy');
  game.step();
  expect(care.heal()).toBe('started');
});

test('con otra función en su sitio no se cura, pero los amigos siguen', () => {
  const { care, overworld } = open((g) => g.set(g.version.functions.healParty + 8, [0, 0]));
  expect(care.heal()).toBe('unsupported');
  expect(isUnavailable(overworld.self())).toBe(false);
});

test('si el programa no es el que conocemos, tampoco', () => {
  const { care } = open((g) => g.set(g.version.functions.spawn + 8, [0, 0]));
  expect(care.heal()).toBe('unsupported');
});
