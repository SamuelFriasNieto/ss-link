import type { Locale } from '@ss-link/core';
import { speciesName, type WildExtra, type WildItem, type WildMethod, type WildPeriod, type WildVariant } from '@ss-link/family-pokemon';
import type { NamedArea } from '../messages';

/** Una especie en un sitio con un método, con todos los mapas y franjas de ese sitio juntos. */
export interface Hit {
  species: number;
  method: WildMethod;
  variant: WildVariant | undefined;
  /** Solo si no sale siempre, como una horda o un cubo de basura: cuántas veces, en tanto por ciento. */
  rate?: number;
  /** Solo si únicamente sale ese día de la semana (0, domingo). */
  weekday?: number;
  /** Solo si hay que pedirlo para verlo. */
  extra?: WildExtra;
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

/** Una especie encontrada y sus sitios, del más al menos probable; el de ahora, el primero. */
export interface SpeciesHits {
  species: number;
  /** El menor nivel al que sale. */
  min: number;
  places: { place: string | null; hit: Hit }[];
}

/** Lo probable que es de verdad, para ordenar: lo de una horda, contando cuántas veces sale una. */
const odds = ({ chance, rate = 100 }: Hit) => chance[1] * rate;

/** Lo encontrado, por especies: cada una sale una vez, con sus sitios debajo. */
export function bySpecies(found: readonly PlaceHits[], here: string | null): SpeciesHits[] {
  const all = new Map<number, SpeciesHits>();
  for (const { place, hits } of found) {
    for (const hit of hits) {
      const own = all.get(hit.species) ?? { species: hit.species, min: hit.min, places: [] };
      all.set(hit.species, own);
      own.min = Math.min(own.min, hit.min);
      own.places.push({ place, hit });
    }
  }
  const isHere = (p: string | null) => Number(p !== null && p === here);
  return [...all.values()].map((s) => ({ ...s, places: s.places.toSorted((a, b) => isHere(b.place) - isHere(a.place) || odds(b.hit) - odds(a.hit)) }));
}

/** El sitio donde está el jugador, delante: que no se quede fuera si hay más de los que caben. */
export const hereFirst = (found: readonly PlaceHits[], here: string | null): PlaceHits[] =>
  here === null ? [...found] : [...found.filter((p) => p.place === here), ...found.filter((p) => p.place !== here)];

const MIN_LETTERS = 2;
/** Lo que se compara de un nombre: letras y números, sin tildes ni mayúsculas, y la «œ» del francés como «oe», que es como se teclea. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}♀♂]/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe');
export const canSearch = (query: string) => plain(query).length >= MIN_LETTERS;

/**
 * Dónde salen las especies que se llaman así, o que llevan un objeto que se llama así: un grupo por sitio, del más al menos
 * probable. Si en el idioma de la app no hay ninguna, se busca por el nombre en inglés: con la app en francés, el juego puede
 * estar en otro idioma, y ese es el nombre que lee quien juega.
 */
export function searchAreas(areas: readonly NamedArea[], query: string, itemName: (id: number) => string | null, locale: Locale): PlaceHits[] {
  if (!canSearch(query)) return [];
  const found = searchNames(areas, plain(query), itemName, locale);
  return found.length ? found : searchNames(areas, plain(query), itemName, 'en');
}

function searchNames(areas: readonly NamedArea[], wanted: string, itemName: (id: number) => string | null, locale: Locale): PlaceHits[] {
  const matches = new Map<number, boolean>();
  const isWanted = (species: number, items: WildItem[]) => {
    if (!matches.has(species))
      matches.set(species, plain(speciesName(species, locale)).includes(wanted) || items.some((it) => plain(itemName(it.item) ?? '').includes(wanted)));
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
  const best = (p: PlaceHits) => odds(p.hits[0]);
  return [...places].map(([place, hits]) => ({ place, hits: [...hits.values()].sort((a, b) => odds(b) - odds(a)) })).sort((a, b) => best(b) - best(a));
}

const keyOf = ({ species, method, variant, weekday }: Pick<Hit, 'species' | 'method' | 'variant' | 'weekday'>) =>
  `${species}/${method}/${variant ?? ''}/${weekday ?? ''}`;

/** Lo buscado en un mapa. Lo que sale en todas las franjas de un método sale siempre. */
function areaHits(groups: NamedArea['groups'], isWanted: (species: number, items: WildItem[]) => boolean): Hit[] {
  const hits = new Map<string, Hit>();
  for (const { method, variant, extra, rate, weekday, period, mons } of groups) {
    for (const { species, min, max, chance, items } of mons) {
      if (!isWanted(species, items)) continue;
      const hit: Hit = {
        species,
        method,
        variant,
        ...(rate !== undefined && { rate }),
        ...(weekday !== undefined && { weekday }),
        ...(extra && { extra }),
        periods: period ? [period] : null,
        min,
        max,
        chance: [chance, chance],
        items,
      };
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
