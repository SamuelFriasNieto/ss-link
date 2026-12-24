import { speciesName, type WildItem, type WildMethod, type WildPeriod, type WildVariant } from '@ss-link/family-pokemon';
import type { NamedArea } from '../messages';

/** Una especie en un sitio con un método, con todos los mapas y franjas de ese sitio juntos. */
export interface Hit {
  species: number;
  method: WildMethod;
  variant: WildVariant | undefined;
  /** Solo en esas franjas; null si sale siempre. */
  periods: WildPeriod[] | null;
  min: number;
  max: number;
  /** La menor y la mayor, según el mapa y la franja. */
  chance: [number, number];
  items: WildItem[];
}

export interface PlaceHits {
  place: string | null;
  /** De más a menos probable. */
  hits: Hit[];
}

const MIN_LETTERS = 2;
/** Lo que se compara de un nombre: letras y números, sin tildes ni mayúsculas. */
const plain = (text: string) => text.normalize('NFD').replace(/[^\p{L}\p{N}♀♂]/gu, '').toLowerCase();
export const canSearch = (query: string) => plain(query).length >= MIN_LETTERS;

/** Dónde salen las especies que se llaman así, o que llevan un objeto que se llama así: un grupo por sitio, del más al menos probable. */
export function searchAreas(areas: readonly NamedArea[], query: string, itemName: (id: number) => string | null): PlaceHits[] {
  if (!canSearch(query)) return [];
  const wanted = plain(query);
  const matches = new Map<number, boolean>();
  const isWanted = (species: number, items: WildItem[]) => {
    if (!matches.has(species)) matches.set(species, plain(speciesName(species)).includes(wanted) || items.some((it) => plain(itemName(it.item) ?? '').includes(wanted)));
    return matches.get(species)!;
  };
  const places = new Map<string | null, Map<string, Hit>>();
  for (const { place, groups } of areas) {
    for (const hit of areaHits(groups, isWanted)) {
      const hits = places.get(place) ?? new Map<string, Hit>();
      places.set(place, hits);
      const key = keyOf(hit);
      const seen = hits.get(key);
      hits.set(key, seen ? join(seen, hit) : hit);
    }
  }
  const best = (p: PlaceHits) => p.hits[0].chance[1];
  return [...places].map(([place, hits]) => ({ place, hits: [...hits.values()].sort((a, b) => b.chance[1] - a.chance[1]) })).sort((a, b) => best(b) - best(a));
}

const keyOf = ({ species, method, variant }: Pick<Hit, 'species' | 'method' | 'variant'>) => `${species}/${method}/${variant ?? ''}`;

/** Lo buscado en un mapa. Lo que sale en todas las franjas de un método sale siempre. */
function areaHits(groups: NamedArea['groups'], isWanted: (species: number, items: WildItem[]) => boolean): Hit[] {
  const hits = new Map<string, Hit>();
  for (const { method, variant, period, mons } of groups) {
    for (const { species, min, max, chance, items } of mons) {
      if (!isWanted(species, items)) continue;
      const hit: Hit = { species, method, variant, periods: period ? [period] : null, min, max, chance: [chance, chance], items };
      const seen = hits.get(keyOf(hit));
      hits.set(keyOf(hit), seen ? join(seen, hit) : hit);
    }
  }
  const all = (hit: Hit) => new Set(groups.flatMap((g) => (g.method === hit.method && g.variant === hit.variant && g.period ? [g.period] : []))).size;
  return [...hits.values()].map((hit) => (hit.periods?.length === all(hit) ? { ...hit, periods: null } : hit));
}

const join = (a: Hit, b: Hit): Hit => ({
  ...a,
  periods: a.periods && b.periods && [...new Set([...a.periods, ...b.periods])],
  min: Math.min(a.min, b.min),
  max: Math.max(a.max, b.max),
  chance: [Math.min(a.chance[0], b.chance[0]), Math.max(a.chance[1], b.chance[1])],
});
