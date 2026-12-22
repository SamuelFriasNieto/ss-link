import type { RomReader } from '@ss-link/core';
import { type DuoSettings, MAX_SPECIES } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import type { TrainerTeam } from './trainers';

/** Los jefes, cada uno con los entrenadores de los que salen sus Pokémon de más, en orden (ADR 0047). */
export type Sources = ReadonlyMap<number, readonly number[]>;

/** Los de un programa, a partir de sus datos (`games/<programa>/difficulty.ts`). */
export function bossSources(data: {
  BOSSES_ALONE: readonly number[];
  REMATCHES: readonly (readonly [number, number])[];
  LINES: readonly (readonly number[])[];
  CIRCLES: readonly (readonly number[])[];
}): Sources {
  const table = new Map<number, readonly number[]>(data.BOSSES_ALONE.map((id) => [id, []]));
  for (const [id, next] of data.REMATCHES) table.set(id, [next]).set(next, []);
  for (const line of data.LINES) line.forEach((id, i) => table.set(id, line.slice(i + 1)));
  for (const circle of data.CIRCLES) circle.forEach((id, i) => table.set(id, [...circle.slice(i + 1), ...circle.slice(0, i)]));
  return table;
}

type Mon = TrainerTeam['mons'][number];
const OTHER_THRESHOLD = 30;

// EvoMethod, igual en HG/SS y en Platino. Solo estos métodos guardan un nivel en el segundo campo.
const BY_LEVEL = new Set([4, 8, 9, 10, 11, 12, 13, 14, 22, 23]);

export async function loadPrevious(rom: RomReader, path: string) {
  const file = (await romFiles(rom)).open(path);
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
  sources: Sources,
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
