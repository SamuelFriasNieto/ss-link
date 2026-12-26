// La dificultad de los combates de entrenador de Blanco y Negro (ADR 0047): los jefes del programa y lo que se lee de la ROM.
import type { RomReader } from '@ss-link/core';
import { bossSources, type DuoSettings, extras, MAX_SPECIES_GEN5, previousOf } from '@ss-link/family-pokemon';
import { program } from '../game';
import * as bw from '../games/bw/difficulty';
import { romStore } from '../rom-files';
import { isSpecies } from '../species';
import type { TrainerTeam } from './trainers';

export const BOSSES = bossSources(bw);

/** Los métodos de evolución que guardan un nivel: los de la 4.ª generación, con uno más por delante, el del intercambio de dos. */
const BY_LEVEL = new Set([4, 9, 10, 11, 12, 13, 14, 15, 23, 24]);

export type Previous = ReadonlyMap<number, { species: number; level: number }>;

export function loadPrevious(rom: RomReader): Promise<Previous | null> {
  const store = romStore(rom);
  return previousOf((species) => store.file(program.archives.evolutions, species), MAX_SPECIES_GEN5, BY_LEVEL);
}

/** Los Pokémon de más de ese entrenador, en orden. */
export const extrasFor = (teams: readonly (TrainerTeam | null)[], previous: Previous, trainer: number, difficulty: DuoSettings['difficulty'], capacity: 3 | 6) =>
  extras(BOSSES, teams, previous, trainer, difficulty, capacity, (species) => isSpecies(species) && !bw.LEGENDS.has(species));
