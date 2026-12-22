// El mapa en marcha, para quien solo lee en un programa donde aún no se ponen personajes: `watchField` pide todas las
// funciones del mapa y la forma de los personajes, y aquí basta con su puntero (ADR 0060).
import type { Memory } from '@ss-link/core';
import type { Program } from '../game';
import { CODE_PART, findFieldPointer } from '../overworld/game-code';

/** El código llega a la memoria al arrancar: se busca un rato y, si no está, es que esta versión es otra. */
const SEARCHES = 10;
const SEARCH_EVERY_MS = 1000;

/** Dónde está `FieldSystem`, o null: no hay mapa en marcha, o aún no se ha encontrado el código que lo señala. */
export function runningField(memory: Memory, region: string, field: NonNullable<Program['field']>): () => number | null {
  let pointer: number | null = null;
  let searches = 0;
  let lastSearch = -Infinity;
  const u32 = (address: number) => memory.read(region, { address, length: 4 })?.u32(address) ?? null;
  return () => {
    if (pointer === null) {
      const now = Date.now();
      if (searches >= SEARCHES || now - lastSearch < SEARCH_EVERY_MS) return null;
      searches++;
      lastSearch = now;
      const code = memory.read(region, CODE_PART);
      pointer = code && findFieldPointer(code);
      if (pointer === null) return null;
    }
    const at = u32(pointer);
    return at && u32(at + field.running) ? at : null;
  };
}
