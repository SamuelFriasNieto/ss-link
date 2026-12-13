// Dónde están las funciones de HeartGold/SoulSilver que hacen falta para poner personajes en el mapa (ADR 0028). Se
// buscan por su huella: las primeras instrucciones de cada una, iguales en todas las versiones aunque cambien de sitio.
// Los nombres son los de github.com/pret/pokeheartgold.
import type { MemoryPart, MemoryView } from '@ss-link/core';

export interface GameCode {
  /** `MapObject_Create(manager, x, z, facing, sprite, movement, map)`: pone un personaje en el mapa. */
  create: number;
  /** `MapObject_Delete(object)`: lo quita. */
  remove: number;
  /** Dirección fija con el puntero al mapa en marcha (`FieldSystem`). */
  fieldPointer: number;
}

/** Donde vive el código fijo del juego, que es donde se busca. Lo que se carga y se descarga va después. */
export const CODE_PART: MemoryPart = { address: 0x02000000, length: 0x110000 };

/** Instrucciones Thumb en hexadecimal; `....`, las que cambian de una versión a otra (saltos a otras funciones). */
const fingerprint = (text: string) => text.split(' ').map((h) => (h === '....' ? null : parseInt(h, 16)));

const CREATE = fingerprint('b510 b086 9c08 9400 9c09 9401 9c0a 9402 2400 9403 9404 9405 .... .... b006 bd10');
const REMOVE = fingerprint('b538 1c04 .... .... 1c05 1c20 .... .... 0429 0c09 .... .... 1c20 .... .... bd38');
/** `sub_0203E324`: una función corta que lee el puntero del mapa. Su dirección va justo detrás del código. */
const FIELD = fingerprint('4804 6800 6840 2800 d101 2000 4770 6940 4770 46c0');

/** La dirección donde aparece la huella, o null si no aparece o si aparece más de una vez. */
function onlyMatch(view: MemoryView, print: (number | null)[]): number | null {
  const { raw, region } = view;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let found: number | null = null;
  for (let off = 0; off + print.length * 2 <= raw.byteLength; off += 2) {
    if (!print.every((h, i) => h === null || h === dv.getUint16(off + i * 2, true))) continue;
    if (found !== null) return null;
    found = region.base + off;
  }
  return found;
}

/** Null si alguna no aparece exactamente una vez: en esa versión no se toca nada. */
export function findGameCode(view: MemoryView): GameCode | null {
  const [create, remove, field] = [CREATE, REMOVE, FIELD].map((print) => onlyMatch(view, print));
  if (create === null || remove === null || field === null) return null;
  const fieldPointer = view.u32(field + FIELD.length * 2);
  const inRam = fieldPointer !== null && fieldPointer >= 0x02000000 && fieldPointer < 0x02400000;
  return inRam ? { create, remove, fieldPointer } : null;
}
