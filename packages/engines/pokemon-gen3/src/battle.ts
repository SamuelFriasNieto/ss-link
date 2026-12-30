// El combate en marcha (ADR 0024). El juego lucha con los dos equipos de la memoria, el tuyo y el rival, y los lleva al día:
// de ahí salen los PS y los PP. Aparte guarda, de cada combatiente, su hueco en el equipo.
import { unavailable } from '@ss-link/core';
import { type BattleReader, type BattleSide, type PartyMon3, PK3_PARTY_SIZE, readSlots3 } from '@ss-link/family-pokemon';
import type { Cartridge } from './cartridge';
import { cartridge as header, program } from './game';
import { type Game, PARTY_SIZE, started, u32, view } from './readers';

/** Los combatientes: tú, el rival, tu segundo y su segundo. */
const BATTLERS = 4;
const [PLAYER, FOE] = [0, 1];
/** El puesto de uno que aún no está: al empezar un combate, su hueco es todavía el del anterior. */
const NOBODY = 0xff;
/** Con dos en el mismo lado, cada uno lleva la mitad de los huecos. */
const HALF = PARTY_SIZE / 2;

type Slots = (PartyMon3 | null)[];

export function battleReader(game: Game, rom: Cartridge | null): BattleReader {
  const { version, texts } = game;
  let before: { own: Slots; foes: Slots } = { own: [], foes: [] };
  let names: string[] | null = null;

  /** El nombre de ese entrenador. La primera vez hay que leerlos de la ROM: mientras, null. */
  const nameOf = (id: number): string | null => {
    if (!names) void rom?.once('entrenadores', () => rom.names(header.trainers)).then((read) => (names = read));
    return names?.[id]?.trim() || null;
  };

  const team = (address: number, last: Slots): Slots => {
    const memory = view(game, address, PARTY_SIZE * PK3_PARTY_SIZE);
    return (memory && readSlots3(memory, address, last)) ?? [];
  };

  return {
    read() {
      if (!started(game)) return unavailable(texts.notStarted);
      const { inBattle, battle } = program;
      const at = version.main + inBattle.at;
      if (!((view(game, at, 1)?.u8(at) ?? 0) & inBattle.bit)) return unavailable(texts.noBattle);
      const flags = u32(game, version.battleFlags);
      const is = (bits: number) => (flags & bits) !== 0;
      if (is(battle.unreadable)) return unavailable(texts.unknownBattle);

      before = { own: team(version.party, before.own), foes: team(version.enemyParty, before.foes) };
      const positions = view(game, version.battlerPositions, BATTLERS);
      const slots = view(game, version.battlerSlots, BATTLERS * 2);
      /** Los huecos en el campo de ese lado. En un doble en el que solo queda uno, el juego puede dar el mismo dos veces. */
      const field = (side: number) =>
        [...new Set([side, side + 2].filter((i) => (positions?.u8(version.battlerPositions + i) ?? NOBODY) !== NOBODY).map((i) => slots?.u16(version.battlerSlots + i * 2)))];
      /** El bando que lleva los huecos de `from` a `to`. */
      const side = (all: Slots, active: (number | null | undefined)[], from: number, to: number, trainer: string | null): BattleSide => {
        const mons = all.slice(from, to).filter((m) => m !== null);
        const out = active.filter((slot) => slot != null && slot >= from && slot < to).map((slot) => all[slot!]).filter((m) => m && m.hp > 0 && !m.egg);
        return { trainer, mons, active: out.map((m) => mons.indexOf(m!)) };
      };

      const opponents = view(game, version.opponents, 4);
      const named = is(battle.trainer) && !is(battle.otherTrainers);
      const name = (i: number) => (named ? nameOf(opponents?.u16(version.opponents + i * 2) ?? 0) : null);
      const out = field(FOE);
      const foes = is(battle.twoTrainers)
        ? [side(before.foes, out, 0, HALF, name(0)), side(before.foes, out, HALF, PARTY_SIZE, name(1))]
        : [side(before.foes, out, 0, PARTY_SIZE, name(0))];
      if (foes.some((foe) => !foe.mons.length)) return unavailable(texts.noBattle);
      // En la Zona Safari estás tú, y no un Pokémon tuyo.
      const player = side(before.own, is(battle.safari) ? [] : field(PLAYER), 0, is(battle.partner) ? HALF : PARTY_SIZE, null);
      return { kind: is(battle.trainer) ? 'trainer' : 'wild', foes, player, source: 'engine' };
    },
  };
}
