// El combate en marcha, con la memoria puesta a mano.
import { isUnavailable, type RomReader } from '@ss-link/core';
import { BATTLE, encodePartyPk3, type PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { FakeCartridge } from './test/fake-cartridge';
import { FakeGame, sessionOf } from './test/fake-game';

const TRAINER = 0x08;
const mon = (species: number, over: Partial<PartyMon> = {}) =>
  partyMon({ pid: 0x1000 + species, species, nickname: 'P', level: 5, hp: 18, maxHp: 20, ...over });
const [torchic, ralts, poochyena, zigzagoon, wurmple, lotad] = [255, 280, 261, 263, 265, 270].map((s) => mon(s));

function playing(...team: PartyMon[]): FakeGame {
  const game = new FakeGame().playing(0, 17, 3, 10);
  game.party(team);
  return game;
}

function reader(game: FakeGame, rom?: RomReader) {
  const cap = sessionOf(game, undefined, rom).ctx.capabilities.get(BATTLE);
  if (isUnavailable(cap)) throw new Error(cap.reason);
  return cap;
}

/** Lo que importa de la lectura: las especies y quién está en el campo. */
function sides(game: FakeGame, battle = reader(game)) {
  const now = battle.read();
  if (isUnavailable(now)) return now.reason;
  const brief = (s: { mons: PartyMon[]; active: number[] }) => [s.mons.map((m) => m.species), s.active];
  return { kind: now.kind, foes: now.foes.map(brief), player: now.player && brief(now.player) };
}

describe('los bandos', () => {
  test('un salvaje, y tu equipo con el que lucha', () => {
    const game = playing(mon(255, { hp: 0 }), ralts).battle({ foes: [poochyena], field: [1, 0] });
    expect(sides(game)).toEqual({ kind: 'wild', foes: [[[261], [0]]], player: [[255, 280], [1]] });
    expect(reader(game).read()).toMatchObject({ source: 'engine', foes: [{ trainer: null, mons: [{ hp: 18, maxHp: 20 }] }] });
  });

  test('un entrenador, con su equipo entero; el debilitado deja el campo hasta que sale otro', () => {
    const game = playing(torchic).battle({ flags: TRAINER, foes: [poochyena, zigzagoon, wurmple] });
    const battle = reader(game);
    expect(sides(game, battle)).toEqual({ kind: 'trainer', foes: [[[261, 263, 265], [0]]], player: [[255], [0]] });
    game.battle({ flags: TRAINER, foes: [mon(261, { hp: 0 }), zigzagoon, wurmple] });
    expect(sides(game, battle)).toMatchObject({ foes: [[[261, 263, 265], []]] });
    game.battle({ flags: TRAINER, foes: [mon(261, { hp: 0 }), zigzagoon, wurmple], field: [0, 2] });
    expect(sides(game, battle)).toMatchObject({ foes: [[[261, 263, 265], [2]]] });
  });

  test('un doble de un entrenador: dos en el campo de cada lado', () => {
    const game = playing(torchic, ralts).battle({ flags: TRAINER | 1, foes: [poochyena, zigzagoon, wurmple], field: [0, 2, 1, 1] });
    expect(sides(game)).toEqual({
      kind: 'trainer',
      foes: [
        [
          [261, 263, 265],
          [2, 1],
        ],
      ],
      player: [
        [255, 280],
        [0, 1],
      ],
    });
  });

  test('en un doble en el que solo queda uno, no sale dos veces', () => {
    const game = playing(torchic).battle({ flags: TRAINER | 1, foes: [poochyena, zigzagoon], field: [0, 0, 0, 1] });
    expect(sides(game)).toMatchObject({ player: [[255], [0]] });
  });

  test('dos entrenadores: un bando cada uno, el segundo desde el cuarto hueco', () => {
    const game = playing(torchic, ralts).battle({ flags: TRAINER | 1 | 0x8000, foes: [poochyena, zigzagoon, null, wurmple, lotad], field: [0, 1, 1, 4] });
    expect(sides(game)).toMatchObject({
      foes: [
        [[261, 263], [1]],
        [[265, 270], [1]],
      ],
    });
  });

  test('con un compañero del juego, que ocupa tus tres últimos huecos, tu bando son los tuyos', () => {
    const game = playing(torchic, ralts, poochyena, zigzagoon, wurmple, lotad).battle({
      flags: TRAINER | 1 | 0x40 | 0x8000 | 0x40_0000,
      foes: [ralts, null, null, lotad],
      field: [1, 0, 3, 3],
    });
    expect(sides(game)).toMatchObject({
      foes: [
        [[280], [0]],
        [[270], [0]],
      ],
      player: [[255, 280, 261], [1]],
    });
  });

  test('en la Zona Safari no lucha ninguno de los tuyos', () => {
    expect(sides(playing(torchic).battle({ flags: 0x80, foes: [poochyena] }))).toMatchObject({ kind: 'wild', foes: [[[261], [0]]], player: [[255], []] });
  });

  test('un huevo no está en el campo', () => {
    expect(sides(playing(mon(255, { egg: true })).battle({ foes: [poochyena] }))).toMatchObject({ player: [[255], []] });
  });

  test('uno que no se lee no descuadra a los demás', () => {
    const bad = encodePartyPk3(poochyena);
    bad[0x13] |= 1;
    expect(sides(playing(torchic).battle({ flags: TRAINER, foes: [bad, zigzagoon, wurmple], field: [0, 2] }))).toMatchObject({ foes: [[[263, 265], [1]]] });
  });

  test('con el menú de equipo abierto, que lo reordena y deja los huecos como estaban, tu bando no cambia', () => {
    const team = [mon(255, { hp: 0 }), ralts, wurmple];
    const game = playing(...team).battle({ foes: [poochyena], field: [1, 0] });
    const battle = reader(game);
    const before = battle.read();
    game.party([team[1], team[0], team[2]]);
    expect(battle.read()).toEqual(before);
    // Con otro ya elegido, y aún en el menú: los PS que cambien ahí se ven.
    game.party([mon(265, { hp: 9 }), team[0], team[1]]);
    expect(sides(game, battle)).toMatchObject({ player: [[255, 280, 265], [1]] });
    expect(battle.read()).toMatchObject({ player: { mons: [{ hp: 0 }, { hp: 18 }, { hp: 9 }] } });
    game.party(team);
    game.battle({ foes: [poochyena], field: [2, 0] });
    expect(sides(game, battle)).toMatchObject({ player: [[255, 280, 265], [2]] });
  });

  test('con un compañero, el menú pone uno suyo entre los tuyos: tampoco cambia', () => {
    const team = [torchic, ralts, poochyena, zigzagoon, wurmple, lotad];
    const game = playing(...team).battle({ flags: TRAINER | 1 | 0x40 | 0x8000 | 0x40_0000, foes: [ralts, null, null, lotad], field: [0, 0, 3, 3] });
    const battle = reader(game);
    const before = battle.read();
    game.party([torchic, zigzagoon, ralts, poochyena, wurmple, lotad]);
    expect(battle.read()).toEqual(before);
  });

  test('el que acaba de salir, por su hueco, aunque sus datos sean aún del anterior', () => {
    const game = playing(torchic, ralts).battle({ foes: [poochyena] });
    const battle = reader(game);
    battle.read();
    game.battle({ foes: [poochyena], field: [1, 0] });
    game.word(game.version.battlers + 0x48, torchic.pid);
    expect(sides(game, battle)).toMatchObject({ player: [[255, 280], [1]] });
  });

  test('uno a medio descifrar sigue como estaba', () => {
    const game = playing(torchic).battle({ foes: [poochyena] });
    const battle = reader(game);
    const before = battle.read();
    const half = encodePartyPk3(poochyena);
    half[0x24] ^= 0xff;
    game.battle({ foes: [half] });
    expect(battle.read()).toEqual(before);
  });
});

describe('cuándo hay combate', () => {
  test('al acabar no hay, aunque el rival siga en la memoria, y en el siguiente nadie está en el campo hasta que sale', () => {
    const game = playing(torchic, ralts).battle({ flags: TRAINER, foes: [poochyena, zigzagoon], field: [1, 1] });
    const battle = reader(game);
    game.inBattle(false);
    expect(sides(game, battle)).toBe('No hay combate');
    game.battle({ foes: [wurmple], field: [null, null] });
    expect(sides(game, battle)).toEqual({ kind: 'wild', foes: [[[265], []]], player: [[255, 280], []] });
    game.battle({ foes: [wurmple] });
    expect(sides(game, battle)).toMatchObject({ foes: [[[265], [0]]], player: [[255, 280], [0]] });
  });

  test('sin partida o sin rival todavía, tampoco', () => {
    expect(sides(playing(torchic).battle({ foes: [] }))).toBe('No hay combate');
    expect(
      sides(
        playing(torchic)
          .battle({ foes: [poochyena] })
          .title(),
      ),
    ).toContain('aún no ha empezado');
  });

  test.each([
    ['por cable', 0x02],
    ['grabado', 0x0100_0000],
    ['grabado de uno por cable', 0x0200_0000],
  ])('uno %s no se lee, y lo dice', (_name, flag) => {
    expect(sides(playing(torchic).battle({ flags: TRAINER | flag, foes: [poochyena] }))).toBe('Esta clase de combate no se sabe leer');
  });
});

describe('el nombre del entrenador', () => {
  /** El de cada bando, cuando la ROM ha contestado. */
  async function names(game: FakeGame, rom?: RomReader) {
    const battle = reader(game, rom);
    battle.read();
    await new Promise((done) => setTimeout(done));
    const now = battle.read();
    return isUnavailable(now) ? now.reason : now.foes.map((f) => f.trainer);
  }
  const rom = () => new FakeCartridge().trainers({ 318: 'CALIXTO', 333: 'ALFREDO' }).rom;

  test('el de la ROM, también con dos', async () => {
    expect(await names(playing(torchic).battle({ flags: TRAINER, foes: [poochyena], opponents: [318, 0] }), rom())).toEqual(['CALIXTO']);
    const two = playing(torchic, ralts).battle({
      flags: TRAINER | 1 | 0x8000,
      foes: [poochyena, null, null, wurmple],
      field: [0, 0, 1, 3],
      opponents: [318, 333],
    });
    expect(await names(two, rom())).toEqual(['CALIXTO', 'ALFREDO']);
  });

  test('sin él: en un salvaje, sin la ROM, si no hay tal entrenador y en los que no salen de esa tabla', async () => {
    expect(await names(playing(torchic).battle({ foes: [poochyena], opponents: [318, 0] }), rom())).toEqual([null]);
    expect(await names(playing(torchic).battle({ flags: TRAINER, foes: [poochyena], opponents: [318, 0] }))).toEqual([null]);
    expect(await names(playing(torchic).battle({ flags: TRAINER, foes: [poochyena], opponents: [900, 0] }), rom())).toEqual([null]);
    for (const flag of [0x100, 0x800, 0x1_0000, 0x20_0000, 0x0400_0000, 0x0800_0000]) {
      expect(await names(playing(torchic).battle({ flags: TRAINER | flag, foes: [poochyena], opponents: [318, 0] }), rom())).toEqual([null]);
    }
  });
});
