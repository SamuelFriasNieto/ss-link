// Lo que un combate en pareja saca de la ROM: las funciones del juego, los equipos de los entrenadores y sus nombres.
import type { MemoryPiece, RomReader } from '@ss-link/core';
import { openArm9, openOverlay } from '@ss-link/system-nds';
import { program } from '../game';
import { romStore } from '../rom-files';
import { loadPrevious } from './difficulty';
import type { DuelDeps } from './duel';
import { findDuoCode } from './functions';
import { loadTeams } from './trainers';

export function romDuelData(rom: RomReader): Pick<DuelDeps, 'code' | 'teams' | 'names' | 'previous'> {
  return {
    async code() {
      const parts = await Promise.all([openArm9(rom), openOverlay(rom, program.eventOverlay), openOverlay(rom, program.battleOverlay)]);
      const [fixed, events, battle] = parts;
      const code = fixed && events && battle && findDuoCode(fixed, events, battle);
      if (!code) return null;
      /** Lo que tiene el juego en ese sitio. Los trozos se solapan: se sabe en cuál está por quién lo pide. */
      const original = ({ address, bytes }: MemoryPiece): MemoryPiece => {
        const inBattle = [code.giveExp, ...Object.values(code.catches)].some(({ at }) => at === address);
        const { base, code: raw } = inBattle ? battle : address === code.event.at || address === code.wild.at ? events : fixed;
        return { address, bytes: raw.slice(address - base, address - base + bytes.length) };
      };
      return { code, original };
    },
    previous: () => loadPrevious(rom),
    teams: () => loadTeams(rom),
    names: () => romStore(rom).texts('trainer'),
  };
}
