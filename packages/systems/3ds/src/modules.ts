// Las piezas del programa (CRO) que un juego de 3DS carga y descarga mientras funciona, por ejemplo, la del mapa. Su
// formato es de Nintendo, y el juego las lleva en una lista enlazada; dónde empieza, lo dice cada motor.
import type { Memory, MemoryPart } from '@ss-link/core';

/** Una pieza: el puntero a su nombre, a la siguiente y a la tabla de sus trozos, de 12 bytes: dónde está y cuánto mide. */
const MODULE = { name: 0x84, next: 0x88, segments: 0xc8, segmentSize: 12 } as const;
/** Los trozos de una pieza, en el orden de la tabla. */
const SEGMENTS = { code: 0, constants: 1, data: 2, zeros: 3 } as const;
/** Más piezas de las que se han visto nunca a la vez (3): si la lista no acaba, no es la lista. */
const MAX_MODULES = 64;
const NAME_SIZE = 16;

const u32 = (memory: Memory, region: string, address: number) => memory.read(region, { address, length: 4 })?.u32(address) ?? null;

/**
 * Las piezas cargadas ahora, por su nombre, y dónde está cada una. `list` es la dirección del puntero a la primera, que
 * es el propio programa y no se da. Con X e Y: una pieza aparece entera de un fotograma a otro, puede ir cada vez a un
 * sitio, y al irse deja su memoria sin usar (ADR 0074).
 */
export function loadedModules(memory: Memory, region: string, list: number): Map<string, number> {
  const found = new Map<string, number>();
  const program = u32(memory, region, list);
  let at = program && u32(memory, region, program + MODULE.next);
  for (let i = 0; at && i < MAX_MODULES; i++) {
    const nameAt = u32(memory, region, at + MODULE.name);
    const letters = nameAt && memory.read(region, { address: nameAt, length: NAME_SIZE });
    if (letters) found.set(String.fromCharCode(...letters.raw).replace(/\0.*$/s, ''), at);
    at = u32(memory, region, at + MODULE.next);
  }
  return found;
}

/** Dónde está un trozo de la pieza que hay en `at`, o null si no lo tiene. */
export function moduleSegment(memory: Memory, region: string, at: number, segment: keyof typeof SEGMENTS): MemoryPart | null {
  const table = u32(memory, region, at + MODULE.segments);
  const entry = table ? table + SEGMENTS[segment] * MODULE.segmentSize : 0;
  const address = entry && u32(memory, region, entry);
  return address ? { address, length: u32(memory, region, entry + 4) ?? 0 } : null;
}
