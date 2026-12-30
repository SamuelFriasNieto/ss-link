// Lo que un combate en pareja saca de la ROM: las funciones del juego, los equipos de los entrenadores y sus nombres.
import type { RomReader } from '@ss-link/core';
import { openArm9, openOverlay } from '@ss-link/system-nds';
import { program } from '../game';
import { romStore } from '../rom-files';
import { loadPrevious } from './difficulty';
import type { VersionData } from '../versions';
import type { DuelDeps } from './duel';
import { findDuoCode, originalIn } from './functions';
import { loadTeams } from './trainers';

export function romDuelData(rom: RomReader, version: VersionData): Pick<DuelDeps, 'code' | 'teams' | 'names' | 'previous'> {
  return {
    async code() {
      if ((await version.ready) === false) return null; // sin las direcciones de la versión no se sabe ni si hay un mapa
      const parts = await Promise.all([openArm9(rom), openOverlay(rom, program.eventOverlay), openOverlay(rom, program.battleOverlay)]);
      const [fixed, events, battle] = parts;
      const code = fixed && events && battle && findDuoCode(fixed, events, battle);
      return code ? { code, original: originalIn(code, fixed, events, battle) } : null;
    },
    previous: () => loadPrevious(rom),
    teams: () => loadTeams(rom),
    names: () => romStore(rom).texts('trainer'),
  };
}
