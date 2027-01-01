// De la ROM: los equipos de los entrenadores y de quién evoluciona cada especie. Con ellos se sabe si un combate se puede cargar
// y qué segundo Pokémon se le presta a quien solo lleva uno.
import type { RomReader } from '@ss-link/core';
import { MAX_SPECIES_GEN6, parseTeam, type Previous, previousOf, type TrainerTeam } from '@ss-link/family-pokemon';
import type { Archives } from '../programs';
import { perMap, romStore } from '../rom-files';

/** Los métodos de evolución que guardan un nivel: los de la 5.ª generación y los nuevos (del revés, con un compañero siniestro, con lluvia, de día, de noche y según el sexo). */
const BY_LEVEL = new Set([4, 9, 10, 11, 12, 13, 14, 15, 23, 24, 28, 30, 31, 32, 33, 34]);

export interface Trainers {
  teams: readonly (TrainerTeam | null)[];
  previous: Previous;
}

/** En su ficha, el combate que propone: 0, individual; 1, doble. */
const ruleAt = ({ wide }: Archives['trainers']): number => (wide ? 6 : 2);
/** El de un entrenador, leído una vez: undefined mientras se lee, y null si no lo hay. */
export function battleRule(rom: RomReader, { trainers }: Archives): (trainer: number) => number | null | undefined {
  const store = romStore(rom);
  return perMap(async (trainer) => (await store.file(trainers.data, trainer))?.[ruleAt(trainers)] ?? null);
}

/** Null si la ROM no los tiene donde debe. */
export async function loadTrainers(rom: RomReader, archives: Archives): Promise<Trainers | null> {
  const store = romStore(rom);
  const { data, teams: mons, count, wide } = archives.trainers;
  const [teams, previous] = await Promise.all([
    Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const [one, team] = await Promise.all([store.file(data, i), store.file(mons, i)]);
        return one && team && parseTeam(one, team, wide);
      }),
    ),
    previousOf((species) => store.file(archives.evolutions, species), MAX_SPECIES_GEN6, BY_LEVEL),
  ]);
  return previous && teams.some((team) => team !== null) ? { teams, previous } : null;
}
