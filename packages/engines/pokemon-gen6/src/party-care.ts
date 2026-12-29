// Curar el equipo en X e Y (ADR 0063): la función del juego que lo hace y de dónde salen los datos.
import type { RomReader } from '@ss-link/core';
import { GamePartyCare, monCare6 } from '@ss-link/family-pokemon';
import { ArmFinder, fingerprint, GameCaller } from '@ss-link/system-3ds';
import { archives, program } from './game';
import { readField } from './overworld/field';
import type { MapSupport } from './overworld/overworld';
import { follow, type Game, pokemon, readProgram, started, teamSlots } from './readers';
import { perMap, romStore } from './rom-files';

/** `(equipo)`: a cada uno le pone los PS al máximo, le quita el estado y le devuelve los PP. En `0x39E0EC`, en X y en Y. */
const HEAL = fingerprint('e92d4070 e1a06000 e5d05018 e3a04000 e3550000 9a...... e3540006 37960104 3a......');
/** Los PP base, en los datos de un movimiento. */
const PP = 5;

/** `support` es undefined mientras se lee la ROM. `fighting`: hay un combate en marcha. */
export function partyCare(game: Game, support: () => MapSupport | null | undefined, rom: RomReader, fighting: () => boolean): GamePartyCare {
  const { memory, region, version } = game;
  const store = romStore(rom);
  const basePp = perMap(async (move) => (await store.file(archives.moves, move))?.[PP] ?? null);
  /** Va por el mismo buzón que los amigos del mapa: si ellos han pedido algo, hay que esperar. */
  let caller: GameCaller | null = null;
  return new GamePartyCare({
    field() {
      const field = support() !== undefined && typeof started(game) === 'number' ? readField(game) : null;
      return field && { busy: field.busy, playerTask: 0 };
    },
    caller: { start: (_, call) => caller?.start(call) ?? false, running: () => caller?.running() ?? false },
    findHeal() {
      const given = support();
      if (!given) return null;
      caller = new GameCaller(memory, region, { site: version.loopSite, to: version.loopStep, block: given.block });
      const code = readProgram(game, given.block);
      return code ? new ArmFinder(code).only(HEAL) : undefined;
    },
    party() {
      const at = started(game);
      return typeof at === 'number' ? follow(game, at + program.party) : null;
    },
    team: (party) =>
      teamSlots(game, party)?.map((slot) => {
        const raw = pokemon(game, slot);
        return { key: raw ? new DataView(raw.buffer).getUint32(0, true) : 0, care: raw && monCare6(raw) };
      }) ?? null,
    fighting,
    basePp: (move) => basePp(move) ?? null,
  });
}
