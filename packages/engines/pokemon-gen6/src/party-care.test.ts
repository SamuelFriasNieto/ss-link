import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { beforeEach, expect, test, vi } from 'vitest';
import type { MapSupport } from './overworld/overworld';
import { partyCare } from './party-care';
import { archive, fakeRom, ROM_FILES } from './test/fake-rom';
import { ORAS, XY } from './test/fake-game';
import { BLOCK, FakeMap } from './test/fake-map';
import { texts } from './texts';

const PARTY = 0x08ce_1c5c;
/** Los datos de un movimiento: los PP base, en el quinto byte. */
const move = (pp: number) => Uint8Array.of(0, 0, 0, 0, 0, pp, 0, 0);
const rom = fakeRom({ ...ROM_FILES, 'a/2/1/2': archive(618, { 10: move(35), 52: move(25) }) }).reader;
const mon = (change: Parameters<typeof rawPk6>[0] = {}) => rawPk6({ egg: false, hp: 20, pp: [35, 0, 25], ...change });

let game: FakeMap;
let fighting: boolean;
const open = (support: MapSupport | null | undefined = { block: BLOCK, area: () => null }) =>
  partyCare(
    { memory: game.memory, region: 'main', version: game.version, texts: texts.es },
    () => support,
    rom,
    () => fighting,
  );

beforeEach(() => {
  game = new FakeMap();
  fighting = false;
  game.party([mon(), mon({ hp: 3 })]);
});

test.each([
  ['X e Y', XY],
  ['Rubí Omega', ORAS],
])('lo cura el juego, con su función y el equipo de la partida: %s', (_, version) => {
  game = new FakeMap(version);
  game.party([mon(), mon({ hp: 3 })]);
  const care = open();
  expect(care.blocked()).toBeNull();
  expect(care.heal()).toBe('started');
  expect(care.healing()).toBe(true);
  game.tick();
  expect(game.healed).toEqual([PARTY]);
  expect(care.healing()).toBe(false);
});

test('en plena forma no hay nada que curar; con un PP gastado o envenenado, sí', async () => {
  game.party([mon()]);
  const care = open();
  care.blocked(); // los PP base se leen de la ROM al mirarlos
  await vi.waitFor(() => expect(care.blocked()).toBe('healthy'));
  game.party([mon({ pp: [35, 0, 24] })]);
  expect(care.blocked()).toBeNull();
  game.party([mon({ status: 8 })]);
  expect(care.blocked()).toBeNull();
});

test('uno que el juego tiene a medio descifrar cuenta como estaba', async () => {
  game.party([mon()]);
  const care = open();
  await vi.waitFor(() => expect(care.blocked()).toBe('healthy'));
  game.party([mon({ plainBattle: true })]);
  expect(care.blocked()).toBe('healthy');
});

test('con un diálogo, sin el mapa o en el título, no', () => {
  const care = open();
  game.event(true);
  expect(care.heal()).toBe('not-on-field');
  game.event(false);
  game.modules('DllBag');
  expect(care.heal()).toBe('not-on-field');
  game.modules('DllField');
  game.reset();
  expect(care.heal()).toBe('not-on-field');
  expect(game.healed).toEqual([]);
});

test('en un combate, no', () => {
  fighting = true;
  expect(open().heal()).toBe('battle');
});

test('si la función no aparece o la ROM no cuadra, en esta versión no se sabe; mientras se lee, aún no', () => {
  const care = partyCare(
    { memory: game.memory, region: 'main', version: game.version, texts: texts.es },
    () => undefined,
    rom,
    () => false,
  );
  expect(care.heal()).toBe('not-on-field');
  expect(open(null).heal()).toBe('unsupported');
  game.noHeal();
  expect(open().heal()).toBe('unsupported');
});
