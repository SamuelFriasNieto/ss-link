// Dónde está el bloque con los datos de la partida (equipo, posición…). El juego lo coloca en un sitio distinto en cada
// carga y guarda su dirección en un puntero fijo, que sí es siempre el mismo en cada versión del juego.
import { type MemoryView, unavailable, type Unavailable } from '@ss-link/core';
import { findParties, PARTY_CAPACITY } from '@ss-link/family-pokemon';
import type { SaveLayout } from './versions';

/** La dirección del bloque en este momento, o por qué no se sabe. */
export type LocateBlock = (view: MemoryView) => number | Unavailable;

export const NO_BLOCK = 'No se encuentra el bloque de la partida (¿estás en la pantalla de título?)';
const NOT_FOUND_YET = 'No se encuentra la partida en la memoria (hasta tener tu primer Pokémon no se puede buscar)';

/** Recorrer los 4 MiB de memoria cuesta varios milisegundos: no se repite en cada lectura. */
const RETRY_MS = 5000;

const follow = (view: MemoryView, pointer: number): number | null => {
  const block = view.u32(pointer);
  return block !== null && block !== 0 && view.contains(block) ? block : null;
};

/** Versión conocida: el puntero está en sus datos. */
export const blockAt =
  (pointer: number): LocateBlock =>
  (view) =>
    follow(view, pointer) ?? unavailable(NO_BLOCK);

/**
 * Busca el puntero al bloque de la partida sin datos de la versión (ADR 0018). El equipo se reconoce en la memoria por
 * su contenido, y está siempre a la misma distancia del principio del bloque. El juego deja además una copia del último
 * guardado, igual pero atrasada: se distinguen en que a la copia no la señala ningún puntero. Si hay varios, vale el
 * primero: los punteros fijos van en memoria antes que los que se crean jugando.
 */
export function findBlockPointer(view: MemoryView, layout: SaveLayout): number | null {
  const blocks = new Set(findParties(view).map((party) => party - layout.party));
  if (blocks.size === 0) return null;
  const { raw, region } = view;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let off = 0; off + 4 <= raw.byteLength; off += 4) if (blocks.has(dv.getUint32(off, true))) return region.base + off;
  return null;
}

/** Versión sin datos: encuentra el puntero una vez y lo sigue como si fuera conocido; si deja de valer, lo busca otra vez. */
export function searchBlock(layout: SaveLayout): LocateBlock {
  let pointer: number | null = null;
  let lastSearch = -Infinity;
  const current = (view: MemoryView): number | null => {
    const block = pointer === null ? null : follow(view, pointer);
    // El equipo empieza siempre con los Pokémon que caben: si no está, eso ya no es el bloque.
    return block !== null && view.u32(block + layout.party) === PARTY_CAPACITY ? block : null;
  };
  return (view) => {
    const block = current(view);
    if (block !== null) return block;
    const now = Date.now();
    if (now - lastSearch < RETRY_MS) return unavailable(NOT_FOUND_YET);
    lastSearch = now;
    pointer = findBlockPointer(view, layout);
    return current(view) ?? unavailable(NOT_FOUND_YET);
  };
}
