// Las funciones del juego que hacen falta para poner personajes en el mapa (ADR 0028), por su huella: sus primeras
// instrucciones, sin los saltos. Son iguales en `IRAS` y en `IRBS`. Están en trozos que el juego carga con el mapa: se buscan
// con uno en marcha.
import type { MemoryPart, MemoryView } from '@ss-link/core';
import { CodeFinder, fingerprint } from '@ss-link/system-nds';

/** Donde se cargan esos trozos. */
export const CODE_PART: MemoryPart = { address: 0x02150000, length: 0xc0000 };

const PRINTS = {
  /** `(gestor, cabecera, zona)`: pone un personaje en el mapa. */
  create: 'b508 2300 .... .... bd08 0000 b5f0 b089 1c07 1c0d 1c14 a800 2100 2224 1c1e .... .... a90e 880a a800',
  /** `(personaje)`: lo quita. */
  remove: 'b510 1c04 .... .... .... .... 2801 d102 1c20 .... .... 1c20 2102 .... .... 2800 d005 1c20 .... .... 1c20 .... ....',
  /** `(efectos, dirección, sitio, personaje, sigue)`: pone el Pokémon de Surf debajo. */
  mount: 'b5f0 b089 1c0e 1c1c 2103 1c07 1c15 .... .... 9002 1c20 9403 .... .... a902 8108 1c20 .... .... a902 8148 1c08 8186 aa06',
  /** `(efecto, datos)`: lo dibuja donde esté el modelo, que es uno para todos. */
  drawMount: 'b538 1c0c 69e0 6800 .... .... 8b21 1c05 .... .... 3454 8821 1c28 .... .... bd38',
  /** `(efecto, datos)`: lleva ese modelo a su sitio. */
  placeMount: 'b5f0 b09d 4b40 1c0c 9000 aa17 210c 8818 1c9b 8010 1c92 1e49 d1f9 89a0 2606 1c07 4377 a817',
  /** `(juego, guion, personaje, montón)`: crea el evento de hablar con alguien. Ponerlo en marcha es cosa de quien llama. */
  talk: 'b538 1c0d 1c14 2100 9100 1c19 1c2a 1c23 .... .... bd38',
  /** `(efecto)`: quita un efecto del mapa. */
  dropEffect: 'b510 1c04 d00c 1c22 32c0 1c21 6812 3118 4790 1c20 30d0 6800 .... .... 2000 6020',
} as const;

export type GameCode = Record<keyof typeof PRINTS, number>;

/** Null si alguna no aparece exactamente una vez: entonces no se toca nada. */
export function findGameCode(view: MemoryView): GameCode | null {
  const code = new CodeFinder(view);
  const found = Object.entries(PRINTS).map(([name, print]) => [name, code.only(fingerprint(print))] as const);
  return found.every(([, at]) => at !== null) ? (Object.fromEntries(found) as GameCode) : null;
}
