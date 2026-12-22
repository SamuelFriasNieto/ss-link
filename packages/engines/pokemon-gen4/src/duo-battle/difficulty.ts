import { ROM_PATHS } from '../tables';
import type { RomReader } from '@ss-link/core';
import { type DuoSettings, MAX_SPECIES } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import type { TrainerTeam } from './trainers';

// Números de entrenador de HG/SS (pret, trainers.h), independientes de las marcas de historia.
// Estar en la tabla basta para usar el ajuste de jefes, incluso en las revanchas sin fuente.
function bossSources() {
  const table = new Map<number, number[]>();
  for (const id of [485, 244, 701, 260, 261, 727, 733, 734, 735, 736, 737]) table.set(id, []);
  // Líderes en el orden de las revanchas del Dojo, luego Alto Mando y ejecutivos Rocket.
  const leaders = [20, 21, 30, 31, 32, 33, 34, 35, 253, 254, 255, 256, 257, 258, 259];
  const pairs = leaders.map((id, i) => [id, 712 + i]);
  pairs.push([245, 702], [247, 703], [418, 704], [246, 705], [486, 706], [488, 487], [479, 478]);
  for (const [id, next] of pairs) {
    table.set(id, [next]);
    table.set(next, []);
  }
  // Rival según su inicial (Cyndaquil, Totodile o Chikorita).
  for (const line of [
    [2, 266, 267, 289, 268, 286, 490],
    [3, 269, 270, 271, 272, 287, 491],
    [265, 1, 263, 288, 264, 285, 489],
  ]) line.forEach((id, i) => table.set(id, line.slice(i + 1)));
  const circle = [162, 160, 164, 161, 163];
  circle.forEach((id, i) => table.set(id, circle.slice(i + 1).concat(circle.slice(0, i))));
  return table;
}

export const sources: ReadonlyMap<number, readonly number[]> = bossSources();

type Mon = TrainerTeam['mons'][number];
const OTHER_THRESHOLD = 30;

// EvoMethod de HG/SS. Solo estos métodos guardan un nivel en el segundo campo.
const BY_LEVEL = new Set([4, 8, 9, 10, 11, 12, 13, 14, 22, 23]);

export async function loadPrevious(rom: RomReader) {
  const file = (await romFiles(rom)).open(ROM_PATHS.evolutions);
  const archive = file && await openNarc(file);
  if (!archive) return null;
  const previous = new Map<number, Mon>();
  for (let species = 1; species <= MAX_SPECIES; species++) {
    const bytes = await archive.file(species);
    if (!bytes || bytes.length < 42) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let offset = 0; offset < 42; offset += 6) {
      const method = view.getUint16(offset, true);
      if (!method) continue;
      const next = view.getUint16(offset + 4, true);
      const level = BY_LEVEL.has(method) ? view.getUint16(offset + 2, true) : OTHER_THRESHOLD;
      if (!next || next > MAX_SPECIES || !level || level > 100) return null;
      previous.set(next, { species, level });
    }
  }
  return previous;
}

export function extras(
  teams: readonly (TrainerTeam | null)[],
  previous: ReadonlyMap<number, Mon>,
  trainer: number,
  difficulty: DuoSettings['difficulty'],
  capacity: 3 | 6,
): Mon[] {
  const order = sources.get(trainer);
  const own = teams[trainer]?.mons;
  if (!own?.length || !order || difficulty === 'Normal') return [];
  const limit = Math.min(capacity - own.length, difficulty === 'Hard' ? 2 : 6);
  const level = Math.max(...own.map(mon => mon.level));
  const seen = new Set(own.map(mon => mon.species));
  const added: Mon[] = [];
  for (const id of order) {
    for (const candidate of teams[id]?.mons ?? []) {
      if (added.length >= limit) return added;
      let species = candidate.species;
      const path = new Set<number>();
      for (let step = previous.get(species); step && level < step.level; step = previous.get(species)) {
        if (path.has(species)) return [];
        path.add(species);
        species = step.species;
      }
      if (!species || species > MAX_SPECIES || seen.has(species)) continue;
      seen.add(species);
      added.push({ species, level });
    }
  }
  return added;
}
