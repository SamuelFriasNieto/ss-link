import { expect, test } from 'vitest';
import { monCare6 } from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { lz11 } from '@ss-link/system-3ds';
import type { MapFile } from './map-file';
import { pokemon } from './readers';
import { GAME_DATA } from './test/fake-game';
import { FakeMap } from './test/fake-map';
import { mapFile } from './test/fake-rom';
import { FakeStory } from './test/fake-story';
import { bossesOf, changesIn, editTeamXY, fillTeamXY, onlyHordesXY, progressXY, trashLists } from './testing';
import { texts } from './texts';
import { loadVersions } from './versions';
import { TABLES, tableGroups } from './wild/table';

/** Como están en el juego: seis huecos por lista, con hasta qué número de cien sale cada uno. */
const LISTS = [
  [
    [569, 50, 5],
    [569, 49, 10],
    [569, 48, 20],
    [569, 47, 60],
    [569, 46, 100],
    [569, 46, 0],
  ],
  [
    [354, 50, 5],
    [354, 49, 10],
    [354, 48, 20],
    [354, 47, 60],
    [354, 46, 100],
    [354, 46, 100],
  ],
  [
    [569, 38, 1],
    [569, 37, 5],
    [569, 36, 10],
    [568, 35, 100],
    [568, 34, 100],
    [568, 34, 0],
  ],
  [
    [479, 38, 1],
    [479, 38, 2],
    [479, 38, 3],
    [479, 38, 4],
    [479, 38, 5],
    [479, 38, 100],
  ],
];
const memory = (lists: number[][][]) => new Uint8Array(Uint32Array.from(lists.flat().flatMap(([species, level, upTo]) => [species, 0, level, upTo])).buffer);

test('las listas de los cubos de basura copiadas son las del juego, y se nota si no', () => {
  expect(memory(LISTS)).toHaveLength(trashLists.length);
  expect(trashLists.different(memory(LISTS))).toEqual([]);
  const other = structuredClone(LISTS);
  other[2][3][0] = 1;
  expect(trashLists.different(memory(other))).toEqual([2]);
});

test('cambia el equipo en marcha y el juego lo sigue dando por bueno', () => {
  const game = new FakeMap();
  game.party([rawPk6({ egg: false }), rawPk6({ egg: false })]);
  expect(editTeamXY(game.memory, (mon, i) => i && mon.hurt())).toBe(true);
  const read = (slot: number) =>
    monCare6(pokemon({ memory: game.memory, region: 'main', version: loadVersions()[0], texts: texts.es }, 0x08ce_1c5c + slot * 4)!);
  expect(read(0)).toMatchObject({ hp: 18, status: 0 });
  expect(read(1)).toMatchObject({ hp: 1, status: 8, moves: [{ pp: 0 }, { pp: 0 }] });
});

test('completa el equipo con copias del último, y las hordas van a su sitio de la tabla', () => {
  const game = new FakeMap();
  const mon = rawPk6({ egg: false });
  game.party([mon, mon, mon]);
  game.count(1);
  expect(fillTeamXY(game.memory, 3)).toBe(true);
  const seen: number[] = [];
  expect(editTeamXY(game.memory, (one) => void seen.push(one.exp()))).toBe(true);
  expect(seen).toHaveLength(3);

  const slots = (species: number) => [[species, 5] as const];
  game.zone(259, lz11(mapFile({ horde: { kind: 5, slots: slots(22) } }))!);
  expect(onlyHordesXY(game.memory, 263, 30)).toBe(true);
  const { mons, rate } = tableGroups(TABLES.xy, { wild: game.bytes(game.wildTable, 0x188) } as MapFile)!.find((g) => g.method === 'horde')!;
  expect([rate, mons]).toEqual([100, [expect.objectContaining({ species: 263, min: 30, max: 30 })]]);
});

test('pone la partida en marcha en un momento de la historia', () => {
  const game = new FakeMap();
  new FakeStory().flag(700).flag(701).play(game, GAME_DATA);
  const progress = progressXY(game.memory);
  progress.put({ badges: [1], set: [698], clear: [700], vars: [[16542, 6]], items: [751, 422, 751] });
  const now = FakeStory.now(game, GAME_DATA);
  expect([now.badges, ...[698, 700, 701].map(now.hasFlag), progress.variable(16542)]).toEqual([2, 1, 0, 1, 6]);
  expect([now.pocket(0xa40), now.pocket(0xbc0)]).toEqual([[[751, 1]], [[422, 1]]]);
});

test('lo que cambia un jefe lleva lo del juego de la partida, y no lo del otro', () => {
  const pyre = bossesOf.oras.filter((b) => b.key === 'team-mt-pyre');
  const items = (gameId: string) => changesIn(gameId, pyre).flatMap((c) => (c.items ?? []).map((i) => i.item));
  expect([items('omega-ruby'), items('alpha-sapphire')]).toEqual([[535], [534]]);
});
