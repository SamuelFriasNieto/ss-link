// Los equipos de los entrenadores, de la ROM del jugador (a/0/9/2 y a/0/9/3): para que uno con un solo Pokémon saque otro
// parecido, porque en un combate en pareja hacen falta dos, y para la dificultad.
import type { RomReader } from '@ss-link/core';
import { parseTeam, type TrainerTeam } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { program } from '../game';

/** Los de todos, por su número, o null si la ROM no los tiene donde debe. */
export async function loadTeams(rom: RomReader): Promise<(TrainerTeam | null)[] | null> {
  const files = await romFiles(rom);
  const { trainers, teams } = program.archives;
  const [data, mons] = await Promise.all(
    [trainers, teams].map(async (path) => {
      const file = files.open(path);
      return file && openNarc(file);
    }),
  );
  if (!data || !mons || data.count !== mons.count) return null;
  return Promise.all(
    Array.from({ length: data.count }, async (_, i) => {
      const [one, team] = await Promise.all([data.file(i), mons.file(i)]);
      return one && team && parseTeam(one, team);
    }),
  );
}
