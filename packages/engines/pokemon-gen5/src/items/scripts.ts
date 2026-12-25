// Los objetos que dan los guiones de la ROM. No se interpreta el guion (cada orden mide lo suyo, y son cientos): se busca la
// forma con la que el juego da un objeto, que es siempre la misma (ADR 0067).
import { program } from '../game';

/** Órdenes: poner una variable (de dos maneras), llamar a un guion común, y poner y quitar una marca. */
const SET = { ground: 0x28, value: 0x2a };
const CALL = 0x1c;
const SET_FLAG = 0x23;
const CLEAR_FLAG = 0x24;
/** Las variables con las que se dice qué objeto y cuántos: las de lo del suelo, y las de lo oculto y lo que se da. */
const GROUND_VARS = [0x800c, 0x800d] as const;
const GIVEN_VARS = [0x8000, 0x8001] as const;
/** Y, en un oculto, la marca que dice que ya se ha cogido. */
const HIDDEN_FLAG = 0x8002;
/** Lo que ocupan juntas las dos órdenes que dicen el objeto y la cantidad. */
const PAIR = 12;
/** Los guiones del suelo y los ocultos empiezan con una orden de dos bytes. */
const OPENING = 2;
/** Hasta dónde se busca, desde el objeto, la marca que lo apunta. */
const REACH = 160;
/** El final de la lista de guiones de un archivo. */
const LIST_END = 0xfd13;
/** Las primeras marcas se borran al cambiar de mapa: no apuntan nada. */
const FIRST_FLAG = 64;

export interface GivenItem {
  item: number;
  count: number;
}
export interface FlaggedItem extends GivenItem {
  /** La marca que dice que ya se tiene. */
  flag: number;
}
export interface Gift extends FlaggedItem {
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
function pairAt(u16: (at: number) => number, at: number, set: number, [itemVar, countVar]: readonly [number, number]): GivenItem | null {
  if (u16(at) !== set || u16(at + 2) !== itemVar || u16(at + 6) !== set || u16(at + 8) !== countVar) return null;
  const [item, count] = [u16(at + 4), u16(at + 10)];
  return item > 0 && item < program.texts.item.count && count > 0 && count <= 99 ? { item, count } : null;
}

/** El objeto del suelo número `index`, del archivo común de todos ellos. */
export function groundItem(file: Uint8Array, index: number): GivenItem | null {
  const start = entries(file)[index];
  return start === undefined ? null : pairAt(reader(file), start + OPENING, SET.ground, GROUND_VARS);
}

/** El oculto número `index`, del suyo, con su marca. */
export function hiddenItem(file: Uint8Array, index: number): FlaggedItem | null {
  const start = entries(file)[index];
  if (start === undefined) return null;
  const u16 = reader(file);
  const given = pairAt(u16, start + OPENING, SET.value, GIVEN_VARS);
  const next = start + OPENING + PAIR;
  return given && u16(next) === SET.value && u16(next + 2) === HIDDEN_FLAG ? { ...given, flag: u16(next + 4) } : null;
}

/**
 * Lo que se da una sola vez en los guiones de un mapa: el objeto, darlo y la primera marca que se pone después. Sin una marca
 * que lo apunte no se puede saber si ya se tiene, o se da más de una vez: no sale. No valen las que esconden personajes
 * (`hides`), que la escena también pone, ni las que el mismo archivo borra: dicen que lo llevas, no que ya te lo dieron.
 */
export function giftsIn(file: Uint8Array, hides: ReadonlySet<number>): Gift[] {
  const u16 = reader(file);
  const starts = entries(file);
  const pairs: { at: number; given: GivenItem }[] = [];
  const cleared = new Set<number>();
  // De byte en byte: hay órdenes de tamaño impar.
  for (let at = starts.length * 4; at + 4 <= file.length; at++) {
    if (u16(at) === CLEAR_FLAG) cleared.add(u16(at + 2));
    const given = pairAt(u16, at, SET.value, GIVEN_VARS);
    if (given && u16(at + PAIR) === CALL && program.items.give.includes(u16(at + PAIR + 2))) pairs.push({ at, given });
  }
  const records = (flag: number) => flag >= FIRST_FLAG && flag < program.items.flags && !hides.has(flag) && !cleared.has(flag);
  return pairs.flatMap(({ at, given }, i): Gift[] => {
    const end = Math.min(at + REACH, file.length, pairs[i + 1]?.at ?? Infinity, ...starts.filter((s) => s > at));
    for (let p = at + PAIR + 4; p + 4 <= end; p++) {
      if (u16(p) !== SET_FLAG || !records(u16(p + 2))) continue;
      const from = Math.max(...starts.filter((s) => s <= at));
      return [{ ...given, flag: u16(p + 2), script: starts.indexOf(from) + 1 }];
    }
    return [];
  });
}
