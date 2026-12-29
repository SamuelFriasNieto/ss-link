import gen4 from '../data/items-es.json';
import gen5 from '../data/items-gen5-es.json';
import gen6 from '../data/items-gen6-es.json';
import type { Generation } from './generation';

const NAMES = gen4 as string[];
/** Lo que cambia en Blanco y Negro: los objetos nuevos y los pocos números que significan otra cosa (vacío: no se usa). */
const GEN5 = gen5 as Record<string, string>;

const MAX: Record<Generation, number> = { 4: NAMES.length - 1, 5: Math.max(...Object.keys(GEN5).map(Number)), 6: gen6.length - 1 };

/** El último objeto de HeartGold y SoulSilver, Blanco y Negro o X e Y. */
export const itemMax = (generation: Generation): number => MAX[generation];

/** Nombre en español de un objeto, por su número en los juegos de esa generación, o null si no lo es. */
export function itemName(id: number, generation: Generation = 4): string | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  if (generation === 6) return gen6[id] || null;
  return (generation === 5 ? (GEN5[id] ?? NAMES[id]) : NAMES[id]) || null;
}

/** Si ese número está en las listas de las dos generaciones y en la 5.ª no es lo mismo que en la 4.ª (que puede no usarlo). */
export const itemReused = (id: number): boolean => id <= MAX[4] && id in GEN5;
