// Los objetos que dan los guiones de la ROM. No se interpreta el guion (cada orden mide lo suyo, y son cientos): se busca la
// forma con la que el juego da un objeto, que es siempre la misma. Los números de las órdenes, en `mapItems` de cada programa.
import type { Game } from '../game';

export type ScriptOrders = Pick<Game['mapItems'], 'setVar' | 'hasSpace' | 'give'>;

/** `callstd` y `setflag`, iguales en toda la generación. */
const CALL_STD = 20;
const SET_FLAG = 30;
/** Las variables con las que se le dice a un guion común qué objeto y cuántos: las de lo que se da y las de lo del suelo. */
const GIFT_VARS = [0x8004, 0x8005] as const;
const GROUND_VARS = [0x8008, 0x8009] as const;
/** Lo que ocupan juntas las dos órdenes que las ponen. */
const PAIR = 12;
/** Hasta dónde se busca, desde el objeto, que lo den y la marca que lo apunta. */
const REACH = 160;
/** El final de la lista de guiones de un archivo. */
const LIST_END = 0xfd13;
/** Las primeras marcas se borran al cambiar de mapa: no apuntan nada. */
const FIRST_FLAG = 64;

export interface GivenItem {
  item: number;
  count: number;
}
export interface Gift extends GivenItem {
  /** Las marcas que dicen que ya se ha dado: basta una. */
  flags: number[];
  /** El guion que lo da, como lo nombran los eventos: del 1 en adelante. */
  script: number;
}

const reader = (file: Uint8Array) => (at: number) => (at >= 0 && at + 2 <= file.length ? file[at] | (file[at + 1] << 8) : -1);

/** Dónde empieza cada guion. */
function entries(file: Uint8Array): number[] {
  const u16 = reader(file);
  const starts: number[] = [];
  for (let at = 0; at + 4 <= file.length && u16(at) !== LIST_END; at += 4) starts.push(at + 4 + (u16(at) | (u16(at + 2) << 16)));
  return starts;
}

/** El objeto y la cantidad que ponen las dos órdenes que hay en `at`, o null si no son esas. */
function pairAt(u16: (at: number) => number, at: number, setVar: number, [itemVar, countVar]: readonly [number, number], lastItem: number): GivenItem | null {
  if (u16(at) !== setVar || u16(at + 2) !== itemVar || u16(at + 6) !== setVar || u16(at + 8) !== countVar) return null;
  const [item, count] = [u16(at + 4), u16(at + 10)];
  return item > 0 && item <= lastItem && count > 0 && count <= 99 ? { item, count } : null;
}

/** El objeto del suelo número `index`, del archivo común de todos ellos: cada guion empieza diciendo cuál es. */
export function groundItem(file: Uint8Array, index: number, { setVar }: ScriptOrders, lastItem: number): GivenItem | null {
  const start = entries(file)[index];
  return start === undefined ? null : pairAt(reader(file), start, setVar, GROUND_VARS, lastItem);
}

/**
 * Lo que se da una sola vez en los guiones de un mapa. Tras decir el objeto, el guion mira si cabe, lo da o pone la marca: si hace
 * otra cosa (saltar, por ejemplo) está eligiendo un premio entre varios. Y sin una marca que lo apunte no se puede saber si
 * ya se tiene, o se da más de una vez: no sale. `hides`: las marcas que esconden personajes, que la escena también pone y que
 * el juego puede traer puestas desde el principio: no dicen nada del regalo.
 */
export function giftsIn(file: Uint8Array, { setVar, hasSpace, give }: ScriptOrders, lastItem: number, flagCount: number, hides: ReadonlySet<number>): Gift[] {
  const u16 = reader(file);
  const starts = entries(file);
  const pairs: { at: number; given: GivenItem }[] = [];
  for (let at = starts.length * 4; at + PAIR <= file.length; at++) {
    const given = pairAt(u16, at, setVar, GIFT_VARS, lastItem);
    if (given) pairs.push({ at, given });
  }
  /** La marca que se pone en `at`, o null si ahí no se pone ninguna. */
  const flagAt = (at: number) => {
    const flag = u16(at) === SET_FLAG ? u16(at + 2) : 0;
    return flag >= FIRST_FLAG && flag < flagCount && !hides.has(flag) ? flag : null;
  };
  const gifts: Gift[] = [];
  pairs.forEach(({ at, given }, i) => {
    const next = at + PAIR;
    if (![hasSpace, CALL_STD, SET_FLAG].includes(u16(next))) return;
    const end = Math.min(at + REACH, file.length, pairs[i + 1]?.at ?? Infinity, ...starts.filter((s) => s > at));
    let handed = next;
    while (handed < end && !(u16(handed) === CALL_STD && give.includes(u16(handed + 2)))) handed++;
    if (handed >= end) return;
    // La marca, pegada delante (Sinnoh casi siempre) o la primera que se pone después.
    let flag: number | null = null;
    for (let p = handed - 4; p >= next && u16(p) === SET_FLAG; p -= 4) flag = flagAt(p) ?? flag;
    for (let p = handed + 4; p + 4 <= end && flag === null; p++) flag = flagAt(p);
    if (flag === null) return;
    const from = Math.max(...starts.filter((s) => s <= at));
    gifts.push({ ...given, flags: [flag], script: starts.indexOf(from) + 1 });
  });
  return gifts;
}
