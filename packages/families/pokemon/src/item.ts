import type { Locale } from '@ss-link/core';
import gen3 from '../data/items-gen3-es.json';
import gen3French from '../data/items-gen3-fr.json';
import gen4 from '../data/items-es.json';
import gen4French from '../data/items-fr.json';
import gen5 from '../data/items-gen5-es.json';
import gen5French from '../data/items-gen5-fr.json';
import gen6 from '../data/items-gen6-es.json';
import gen6French from '../data/items-gen6-fr.json';
import type { Generation } from './generation';

interface Names {
  3: readonly string[];
  4: readonly string[];
  /** Lo que cambia en Blanco y Negro: los objetos nuevos y los pocos números que significan otra cosa (vacío: no se usa). */
  5: Readonly<Record<string, string>>;
  6: readonly string[];
}
const es: Names = { 3: gen3, 4: gen4, 5: gen5, 6: gen6 };
const fr: Names = { 3: gen3French, 4: gen4French, 5: gen5French, 6: gen6French };
/** La app no los tiene en inglés ni en portugués: salen en español (ADR 0042). Los números son los mismos en todos los idiomas. */
const NAMES: Record<Locale, Names> = { es, en: es, 'pt-BR': es, fr };

const MAX: Record<Generation, number> = { 3: gen3.length - 1, 4: gen4.length - 1, 5: Math.max(...Object.keys(gen5).map(Number)), 6: gen6.length - 1 };

/** El último objeto de Esmeralda, HeartGold y SoulSilver, Blanco y Negro o Rubí Omega y Zafiro Alfa. */
export const itemMax = (generation: Generation): number => MAX[generation];

/** Nombre de un objeto en ese idioma, por su número en los juegos de esa generación, o null si no lo es. */
export function itemName(id: number, generation: Generation = 4, locale: Locale = 'es'): string | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  const names = NAMES[locale];
  return (generation === 5 ? (names[5][id] ?? names[4][id]) : names[generation][id]) || null;
}

/** Las que tienen su propia numeración: la de Blanco y Negro sigue la de la 4.ª, salvo unos pocos números. */
const apart = (generation: Generation) => generation === 3 || generation === 6;

/** Si ese número puede ser otro objeto en la otra generación: siempre, si una de las dos numera a su manera; entre la 4.ª y la 5.ª, los que cambian (la 4.ª puede no usarlos). */
export const itemDiffers = (id: number, a: Generation, b: Generation): boolean => a !== b && (apart(a) || apart(b) || (id <= MAX[4] && id in gen5));
