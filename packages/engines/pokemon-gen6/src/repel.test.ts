import { lz11 } from '@ss-link/system-3ds';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { gameRepel } from './repel';
import { FakeMap } from './test/fake-map';
import { fakeRom, mapFile, maps, ROM_FILES } from './test/fake-rom';
import { texts } from './texts';
import { loadVersions } from './versions';

const STEPS = 0x08c6_727c + 0x15fae;
const [ROUTE, OTHER] = [259, 262];
const slots = (species: number) => [[species, 5] as const];
const GROUPS = {
  grass: { kind: 1, slots: slots(16) },
  yellow: { kind: 2, slots: slots(17) },
  rough: { kind: 4, slots: slots(18) },
  surf: { kind: 1, slots: slots(19) },
  rock: { kind: 1, slots: slots(20) },
  oldRod: { kind: 1, slots: slots(21) },
  horde: { kind: 5, slots: slots(22) },
};
/** Un arbusto, y el ave legendaria, que se mueve de otra manera. */
const LURKERS = [
  { id: 5, model: 0x2002, movement: 9, range: 3 },
  { id: 6, model: 0x2005, movement: 4, range: 7 },
];
const FILES = { [ROUTE]: mapFile(GROUPS, LURKERS), [OTHER]: mapFile({ grass: { kind: 1, slots: slots(30) } }) };
const RATES = [1, 2, 0, 0, 4, 1, 1, 1, 0, 0, 5];

let game: FakeMap;
let rom: ReturnType<typeof fakeRom>;
let repel: ReturnType<typeof gameRepel>;
const start = () => (repel = gameRepel({ memory: game.memory, region: 'main', version: loadVersions()[0], texts: texts.es }, 'es', rom.reader));
const rates = () => [...game.bytes(game.wildTable, 11)];
const steps = () => game.bytes(STEPS, 1)[0];

beforeEach(() => {
  game = new FakeMap();
  rom = fakeRom({ ...ROM_FILES, 'a/0/1/2': maps({}, 360, FILES) });
  game.zone(ROUTE, lz11(FILES[ROUTE])!);
  game.put(STEPS, [0]);
  start();
});

describe('todos', () => {
  test('no sale nadie al andar ni al hacer Surf: tampoco de las flores ni en horda. Golpe Roca y la pesca siguen', () => {
    expect(repel.apply('all')).toBe(true);
    expect(rates()).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 5]);
    expect(steps()).toBe(0);
    expect(repel.blocksAll()).toBe(true);
    repel.apply('off');
    expect(rates()).toEqual(RATES);
    expect(repel.blocksAll()).toBe(false);
  });

  test('los de un estado guardado con él puesto salen de la ROM', async () => {
    game.put(game.wildTable, [0, 0, 0, 0, 0, 0]);
    repel.apply('off');
    await vi.waitFor(() => {
      repel.apply('off');
      expect(rates()).toEqual(RATES);
    });
  });

  test('al cambiar de mapa se quitan en el nuevo; uno sin tabla no se toca', () => {
    repel.apply('all');
    game.zone(OTHER, lz11(FILES[OTHER])!);
    repel.apply('all');
    expect(rates()[0]).toBe(0);
    const bare = lz11(mapFile())!;
    game.zone(3, bare);
    repel.apply('all');
    expect(game.bytes(0x08e1_0000, bare.length)).toEqual(bare);
  });

  test('los que están al acecho no ven al jugador, y vuelven a verlo al quitarlo', async () => {
    const [bush, bird] = [game.lurker(5, 0x2002, 3), game.lurker(6, 0x2005, 7, 4)];
    repel.apply('all');
    expect([bush, bird].map((at) => game.r16(at + 0x4e))).toEqual([0, 7]);
    for (const mode of ['weak', 'off'] as const) {
      game.w16(bush + 0x4e, 0);
      await vi.waitFor(() => {
        repel.apply(mode);
        expect(game.r16(bush + 0x4e)).toBe(3);
      });
    }
  });
});

describe('solo débiles', () => {
  test('mantiene dos pasos de Repelente en la partida, solo con el mapa libre', () => {
    game.event(true);
    repel.apply('weak');
    expect(steps()).toBe(0);
    game.event(false);
    repel.apply('weak');
    expect(steps()).toBe(2);
    expect(rates()).toEqual(RATES);
    repel.apply('off');
    expect(steps()).toBe(0);
  });
});

test('sin mapa en marcha, o si lo cargado no es el archivo de un mapa, no toca nada', () => {
  game.put(0x08e1_0000, [0]);
  repel.apply('all');
  expect(rates()).toEqual(RATES);
  game.zone(ROUTE, lz11(FILES[ROUTE])!);
  game.modules('DllBattle');
  expect(repel.apply('all')).toBe(true);
  expect(rates()).toEqual(RATES);
  game.modules('DllField');
  game.reset();
  expect(repel.apply('all')).toBe(true);
  expect(rates()).toEqual(RATES);
});

test('con otro programa, dice que no', () => {
  game.otherProgram();
  expect(repel.apply('all')).toMatchObject({ unavailable: true });
  expect(rates()).toEqual(RATES);
});
