// Los equipos de los entrenadores, de la ROM del jugador: para que uno con un solo Pokémon saque otro parecido, porque en
// un combate en pareja hacen falta dos. El formato es el mismo en todas las versiones, salvo lo que ocupa cada Pokémon.
import type { RomReader } from '@ss-link/core';
import { openNarc, romFiles } from '@ss-link/system-nds';

export interface TrainerTeam {
  trainerClass: number;
  mons: { species: number; level: number }[];
}

/** `data`: tipo (bit 0, con movimientos; bit 1, con objeto), clase, y en el cuarto byte, cuántos. `base`: lo que ocupa un Pokémon sin nada de eso (`trainerMon`; en Diamante no llevan el sello). */
export function parseTeam(data: Uint8Array, team: Uint8Array, base: number): TrainerTeam | null {
  if (data.length < 4) return null;
  const size = base + (data[0] & 1 ? 8 : 0) + (data[0] & 2 ? 2 : 0);
  const dv = new DataView(team.buffer, team.byteOffset, team.byteLength);
  if (data[3] * size > team.length) return null;
  // La especie lleva la forma en los bits de arriba.
  const mons = Array.from({ length: data[3] }, (_, i) => ({ level: dv.getUint16(i * size + 2, true), species: dv.getUint16(i * size + 4, true) & 0x3ff }));
  return { trainerClass: data[1], mons };
}

/** Los de todos, por su número, o null si la ROM no los tiene donde debe. */
export async function loadTeams(rom: RomReader, archives: { trainers: string; teams: string }, trainerMon: number): Promise<(TrainerTeam | null)[] | null> {
  const files = await romFiles(rom);
  const [data, teams] = await Promise.all(
    [archives.trainers, archives.teams].map(async (path) => {
      const file = files.open(path);
      return file && openNarc(file);
    }),
  );
  if (!data || !teams || data.count !== teams.count) return null;
  return Promise.all(
    Array.from({ length: data.count }, async (_, i) => {
      const [one, team] = await Promise.all([data.file(i), teams.file(i)]);
      return one && team && parseTeam(one, team, trainerMon);
    }),
  );
}

/**
 * A quién se le pide prestado el segundo: al Pokémon de nivel más cercano, de otra especie, que lleve alguien de la misma
 * clase; y si nadie de esa clase tiene otro, de cualquiera.
 */
export function spareFor(teams: readonly (TrainerTeam | null)[], trainer: number): { trainer: number; slot: number } | null {
  const own = teams[trainer];
  const [only] = own?.mons ?? [];
  if (!own || !only) return null;
  for (const sameClass of [true, false]) {
    let best: { trainer: number; slot: number; off: number } | null = null;
    teams.forEach((team, t) => {
      if (!team || t === trainer || (team.trainerClass === own.trainerClass) !== sameClass) return;
      team.mons.forEach((mon, slot) => {
        const off = Math.abs(mon.level - only.level);
        if (mon.species !== 0 && mon.species !== only.species && (!best || off < best.off)) best = { trainer: t, slot, off };
      });
    });
    const found = best as { trainer: number; slot: number } | null;
    if (found) return { trainer: found.trainer, slot: found.slot };
  }
  return null;
}
