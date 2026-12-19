// El variocolor y el tamaño del Pokémon de un amigo (ADR 0049). El juego solo los dibuja si el número del personaje es el
// 253, el de tu Pokémon, y ese no se puede usar: para el juego, «tu Pokémon» es el primero con ese número. Así que en las
// cinco comprobaciones del trozo 1 de la ROM (el del mapa), el salto a `MapObject_GetID` pasa a una función nuestra que
// dice 253 para los números 239 a 245, y el número de siempre para los demás. Nada más del juego ve otra cosa.
// Los nombres son los de github.com/pret/pokeheartgold (`ov01_0220553C`, `ov01_02205584`, `ov01_022055B0`,
// `ov01_022055DC` y `ov01_02205808`, en `asm/overlay_01_022053EC.s`).
import { MemoryView, type MemoryPiece } from '@ss-link/core';
import type { Overlay } from '@ss-link/system-nds';
import { CodeFinder, fingerprint } from '../code-finder';
import { assemble } from '../thumb-asm';

/** Lo que ocupa nuestro bloque: la marca y la función. */
export const LOOK_SIZE = 0x20;
const CODE_AT = 4;
export const MARK = 0x4b4f4c53; // "SLOK"

/** Las funciones, y en qué media palabra de cada una está el salto a `MapObject_GetID` que va antes de `cmp r0, #0xfd`. */
const FUNCTIONS = [
  { print: 'b510 1c04 .... .... 28fd d005 28fa d003 28fb d001 2000 bd10 1c20 2102 .... .... 2101 4008 bd10', calls: [2] },
  {
    // Las tres que leen el tamaño, una detrás de otra.
    print:
      'b538 2101 1c04 .... .... 0400 0c05 1c20 .... .... 28fd d001 2000 bd38 0628 0e00 1101 200f 4008 0600 0e00 bd38 ' +
      'b538 2101 1c04 .... .... 0400 0c05 1c20 .... .... 28fd d001 2000 bd38 0628 0e01 200f 4008 0600 0e00 bd38 0000 ' +
      'b538 2101 1c04 .... .... 0400 0c05 1c20 .... .... 28fd d001 2000 bd38 1229 200f 4008 0600 0e00 bd38',
    calls: [8, 30, 52],
  },
  { print: 'b5f8 b08a 1c0d 1c06 1c28 1c14 .... .... 1c07 1c28 .... .... 1c01 1c38 aa00 .... .... 1c28 .... .... 28fd d003 28fa d001 28fb d116 1c30', calls: [18] },
];

const FIRST = 239;
const LAST = 245;
const FOLLOW_MON_ID = 253;

// Como `MapObject_GetID` (`ldr r0, [r0, #8]`), pero con nuestros números cambiados. Solo toca r0 y r1, que quien llama
// no espera que se conserven.
const SOURCE = `
look_id:
  ldr r0, [r0, #8]
  movs r1, r0
  subs r1, #${FIRST}
  cmp r1, #${LAST - FIRST}
  bhi look_out
  movs r0, #${FOLLOW_MON_ID}
look_out:
  bx lr
`;

export interface Check {
  at: number;
  /** Lo que hay ahí en el juego: el salto a `MapObject_GetID`. */
  game: Uint8Array;
}

/** Los cinco saltos, o null si alguna función no aparece justo una vez o si no van todos al mismo sitio. */
export function findChecks({ base, code }: Overlay): Check[] | null {
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const checks: Check[] = [];
  for (const { print, calls } of FUNCTIONS) {
    const found = finder.only(fingerprint(print));
    if (found === null) return null;
    for (const half of calls) {
      const at = found + half * 2;
      checks.push({ at, game: code.slice(at - base, at - base + 4) });
    }
  }
  const targets = new Set(checks.map(({ at }) => finder.callAt(at)));
  return targets.size === 1 && !targets.has(null) ? checks : null;
}

/** `bl`: llama a `to` desde `at`. */
function callTo(at: number, to: number): Uint8Array {
  const offset = (to - (at + 4)) >> 1;
  return new Uint8Array(Uint16Array.of(0xf000 | ((offset >> 11) & 0x7ff), 0xf800 | (offset & 0x7ff)).buffer);
}

export interface Look {
  block: MemoryPiece;
  /** Los saltos, en el mismo orden que las comprobaciones. */
  sites: MemoryPiece[];
}

/** Nuestra función, colocada en `base` (múltiplo de 4), y los saltos a ella. */
export function buildLook(checks: readonly Check[], base: number): Look {
  const { bytes, labels } = assemble(SOURCE, base + CODE_AT);
  if (CODE_AT + bytes.length > LOOK_SIZE) throw new Error(`La función del Pokémon que sigue no cabe en su sitio: ocupa ${CODE_AT + bytes.length} bytes`);
  const block = new Uint8Array(LOOK_SIZE);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, CODE_AT);
  return { block: { address: base, bytes: block }, sites: checks.map(({ at }) => ({ address: at, bytes: callTo(at, labels.look_id) })) };
}
