import type { MemoryView } from '@ss-link/core';

/** Una región vista como palabras de 32 bits, para buscar en ella. */
export interface Words {
  base: number;
  words: Uint32Array;
}

/** Las palabras alineadas de la vista. No las guardes: es la memoria del juego en este momento. */
export function wordsOf({ raw, region }: MemoryView): Words {
  // `Uint32Array` no puede empezar en una dirección impar: en ese caso, sobre una copia.
  const bytes = raw.byteOffset % 4 === 0 ? raw : new Uint8Array(raw);
  return { base: region.base, words: new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >>> 2) };
}

/**
 * Las direcciones en las que está `value`, en orden. Busca con `indexOf`, que es código nativo en cualquier motor de
 * JavaScript: recorrer los 4 MiB de una DS con un bucle para el juego unos 200 ms en QuickJS, que no compila (#559).
 */
export function addressesOf({ base, words }: Words, value: number): number[] {
  const found: number[] = [];
  for (let i = words.indexOf(value); i !== -1; i = words.indexOf(value, i + 1)) found.push(base + i * 4);
  return found;
}
