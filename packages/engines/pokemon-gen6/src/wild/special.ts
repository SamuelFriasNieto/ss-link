// Los salvajes que no están en la tabla de su mapa (ADR 0060): los que están al acecho y los de los cubos de basura.
import { MAX_SPECIES_GEN6, type WildGroup, type WildMethod, type WildMon } from '@ss-link/family-pokemon';
import { ambushes, trashCans } from '../game';
import type { MapCharacter } from '../map-file';

const HOLE = { size: 8, level: 4, chance: 5 } as const;
/** Cómo se llama cada aspecto de los que están al acecho, en el orden en que se enseñan. */
const LOOKS: readonly { model: number; method: WildMethod }[] = [
  { model: 0x2002, method: 'bush' },
  { model: 0x2006, method: 'ceiling' },
  { model: 0x2005, method: 'sky-shadow' },
];
/** Cómo se mueve el que está al acecho: con el mismo aspecto hay otras cosas, como el ave legendaria. */
const LURKING = 9;
export const isLurking = ({ model, movement }: { model: number; movement: number }): boolean =>
  movement === LURKING && LOOKS.some((look) => look.model === model);

/** Lo que sale de una lista, o null si no cuadra. */
function parseList(lists: Uint8Array, n: number): WildMon[] | null {
  const from = n * ambushes.size;
  if (from + ambushes.size > lists.length) return null;
  const view = new DataView(lists.buffer, lists.byteOffset, lists.byteLength);
  const mons = new Map<number, WildMon>();
  let total = 0;
  for (let i = 0; i < ambushes.holes; i++) {
    const at = from + i * HOLE.size;
    const [species, level, chance] = [view.getUint32(at, true), lists[at + HOLE.level], lists[at + HOLE.chance]];
    if (!species) continue;
    if (species > MAX_SPECIES_GEN6 || !level || level > 100) return null;
    const seen = mons.get(species) ?? { species, min: level, max: level, chance: 0, items: [] };
    mons.set(species, seen);
    seen.min = Math.min(seen.min, level);
    seen.max = Math.max(seen.max, level);
    seen.chance += chance;
    total += chance;
  }
  return total === 100 ? [...mons.values()].sort((a, b) => b.chance - a.chance) : null;
}

/** Los que están al acecho en un mapa, o null si alguna lista no cuadra. `lists` solo se pide si hay alguno. */
export async function ambushGroups(characters: readonly MapCharacter[], lists: () => Promise<Uint8Array | null>): Promise<WildGroup[] | null> {
  const lurking = characters.filter((c) => c.movement === LURKING);
  const groups: WildGroup[] = [];
  for (const { model, method } of LOOKS) {
    // En un mismo mapa, todas las listas de un aspecto son iguales: vale la primera.
    const first = lurking.find((c) => c.model === model);
    if (!first) continue;
    const all = await lists();
    const mons = all && parseList(all, first.param);
    if (!mons) return null;
    groups.push({ method, mons });
  }
  return groups;
}

/** Los de los cubos de basura de un mapa. */
export const trashGroups = (map: number): WildGroup[] =>
  (trashCans.maps[map] ?? []).map(({ weekday, mons }) => ({
    method: 'trash-can',
    rate: trashCans.rate,
    ...(weekday !== undefined && { weekday }),
    mons: mons.map((mon) => ({ ...mon, items: [] })),
  }));
