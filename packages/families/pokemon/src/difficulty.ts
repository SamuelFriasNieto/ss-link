// La dificultad de los combates de entrenador (ADR 0047), igual en todas las generaciones: de quién salen los Pokémon de más
// de cada jefe, y a qué forma bajan para el nivel que tiene. Los jefes y los equipos los pone cada motor.
import type { DuoSettings } from './capabilities';

type Mon = { species: number; level: number };
/** De quién evoluciona cada especie, y a qué nivel. */
export type Previous = ReadonlyMap<number, Mon>;
type Team = { mons: readonly Mon[] };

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

const OTHER_THRESHOLD = 30;

/**
 * De quién sale cada especie y a qué nivel, de la tabla de evoluciones de la ROM: siete por especie, de seis bytes (método,
 * dato y en quién). `byLevel`: los métodos en los que el dato es un nivel; en los demás se da por hecho el 30.
 */
export async function previousOf(
  file: (species: number) => Promise<Uint8Array | null>,
  maxSpecies: number,
  byLevel: ReadonlySet<number>,
): Promise<Map<number, Mon> | null> {
  const previous = new Map<number, Mon>();
  for (let species = 1; species <= maxSpecies; species++) {
    const bytes = await file(species);
    if (!bytes || bytes.length < 42) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let offset = 0; offset < 42; offset += 6) {
      const method = view.getUint16(offset, true);
      if (!method) continue;
      const next = view.getUint16(offset + 4, true);
      const level = byLevel.has(method) ? view.getUint16(offset + 2, true) : OTHER_THRESHOLD;
      if (!next || next > maxSpecies || !level || level > 100) return null;
      previous.set(next, { species, level });
    }
  }
  return previous;
}

/** Los Pokémon de más de un jefe. `allowed`: si esa especie existe en el juego y puede salir de más. */
export function extras(
  sources: Sources,
  teams: readonly (Team | null)[],
  previous: Previous,
  trainer: number,
  difficulty: DuoSettings['difficulty'],
  capacity: 3 | 6,
  allowed: (species: number) => boolean,
): Mon[] {
  const order = sources.get(trainer);
  const own = teams[trainer]?.mons;
  if (!own?.length || !order || difficulty === 'Normal') return [];
  const limit = Math.min(capacity - own.length, difficulty === 'Hard' ? 2 : 6);
  const level = Math.max(...own.map((mon) => mon.level));
  const seen = new Set(own.map((mon) => mon.species));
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
      if (!allowed(species) || seen.has(species)) continue;
      seen.add(species);
      added.push({ species, level });
    }
  }
  return added;
}
