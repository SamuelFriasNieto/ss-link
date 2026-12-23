// La experiencia de los que no combaten, repartida por el propio juego (ADR 0044). Tres puntos de su código de combate
// saltan a un bloque nuestro. Los nombres son los de github.com/pret/pokeheartgold:
// - `scan` y `total`, en `Task_GetExp`: a quién le toca experiencia y cuánta.
// - `count`, en `BtlCmd_CalcExpGain`: cuántos llevan Repartir Experiencia, que quita la mitad a los que luchan.
// El bloque lee dos datos: qué huecos del equipo pueden cobrar sin luchar, y qué parte. Con los dos a cero, hace lo mismo
// que el original: apagar la opción es ponerlos a cero, sin tocar código.
import { type Alternative, findAlternative } from '../patterns';
import { MemoryView, type MemoryPiece } from '@ss-link/core';
import { assemble, CodeFinder, type Overlay } from '@ss-link/system-nds';

/** Lo que ocupa el bloque: la marca, los dos datos y el código. */
export const BLOCK_SIZE = 0x80;
/** Los datos, en palabras: los huecos (un bit cada uno) y la parte (`shareFactor`). */
export const DATA_AT = 4;
export const DATA_SIZE = 8;
const CODE_AT = DATA_AT + DATA_SIZE;
export const MARK = 0x58455353; // "SSEX"

/** La parte, en 1024 partes: el procesador de la DS no divide. */
const WHOLE_BITS = 10;
export const shareFactor = (percent: number): number => Math.round((percent << WHOLE_BITS) / 100);

/** La misma cuenta que hace el código del juego, para los combates en pareja. */
export function benchExp(exp: number, percent: number): number {
  return exp > 0 && percent > 0 ? Math.max(1, (exp * shareFactor(percent)) >>> WHOLE_BITS) : 0;
}

/** En la pila de `Task_GetExp`: el contexto del combate y lo que le toca a este. */
interface Stack {
  context: number;
  amount: number;
}
interface PointReads {
  /** Dónde van en la huella las dos instrucciones (4 bytes) que se cambian por el salto. */
  at: number;
  stack?: Stack;
}

/** En cada punto, su huella: la de HG/SS y Platino, y la de Diamante. */
const POINTS = {
  scan: [
    { print: '6861 980a 1840 30a4 6800 4210 d106', reads: { at: 3 } },
    { print: '6861 9809 1840 30a4 6800 4210 d106', reads: { at: 3 } },
  ],
  total: [
    { print: '9911 008a 9909 1889 31a4 6809 4208 d003 9809 309c 6800 900e 9806 2833 d106', reads: { at: 4, stack: { context: 0x24, amount: 0x38 } } },
    { print: '9910 008a 9908 1889 31a4 6809 4208 d003 9808 309c 6800 900d 9806 2832 d106', reads: { at: 4, stack: { context: 0x20, amount: 0x34 } } },
  ],
  count: [
    { print: '2833 d102 9800 1c40 9000 1c38', reads: { at: 2 } },
    { print: '2832 d102 9800 1c40 9000 1c38', reads: { at: 2 } },
  ],
} as const satisfies Record<string, readonly Alternative<PointReads>[]>;
type Point = keyof typeof POINTS;

// Se llega con `bl`, sin sitio propio en la pila: se lee la de la función del juego. Cada parte empieza por las dos
// instrucciones a las que sustituye. Solo cambia registros que el juego no usa después.
const source = ({ context, amount }: Stack): string => `
; r0: la lista de los que lucharon contra este rival. Vuelve con los demás dentro.
scan:
  adds r0, #0xa4
  ldr r0, [r0]
  ldr r3, =data
  ldr r3, [r3]
  orrs r0, r3
  bx lr
; r0: el bit de este. El juego le da lo de un combatiente si está en r1: al resto se le pone aquí su parte.
total:
  adds r1, #0xa4
  ldr r1, [r1]
  tst r0, r1
  bne total_out
  ldr r3, =data
  ldr r2, [r3]
  tst r0, r2
  beq total_out
  ldr r0, [sp, #${context}]
  adds r0, #0x9c
  ldr r0, [r0]
  ldr r2, [r3, #4]
  muls r0, r2
  lsrs r0, r0, #${WHOLE_BITS}
  bne total_put
  movs r0, #1
total_put:
  str r0, [sp, #${amount}]
  movs r1, #0
total_out:
  bx lr
; Uno más que lleva Repartir Experiencia, salvo si ya cobra todo el equipo.
count:
  ldr r0, =data
  ldr r0, [r0]
  cmp r0, #0
  bne count_same
  ldr r0, [sp]
  adds r0, r0, #1
  bx lr
count_same:
  ldr r0, [sp]
  bx lr
`;

export interface Site {
  name: Point;
  at: number;
  /** Lo que hay ahí en el juego. */
  game: Uint8Array;
  /** Solo en `total`, el que la usa. */
  stack?: Stack;
}

/** Los tres puntos en el código de combate de esta versión, o null si alguno no aparece justo una vez. */
export function findSites({ base, code }: Overlay): Site[] | null {
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const sites: Site[] = [];
  for (const name of Object.keys(POINTS) as Point[]) {
    const found = findAlternative<PointReads>(finder, POINTS[name]);
    if (found === null) return null;
    const at = found.at + found.reads.at * 2;
    sites.push({ name, at, game: code.slice(at - base, at - base + 4), stack: found.reads.stack });
  }
  return sites;
}

/** `bl`: llama a `to` desde `at`. */
export function callTo(at: number, to: number): Uint8Array {
  const offset = (to - (at + 4)) >> 1;
  return new Uint8Array(Uint16Array.of(0xf000 | ((offset >> 11) & 0x7ff), 0xf800 | (offset & 0x7ff)).buffer);
}

export interface Hooks {
  /** Nuestro bloque, con los datos a cero. */
  block: MemoryPiece;
  /** Los saltos, en el mismo orden que los puntos. */
  sites: MemoryPiece[];
}

/** El código para esta versión, colocado en `base` (múltiplo de 4). */
export function buildHooks(sites: readonly Site[], base: number): Hooks {
  const stack = sites.find((site) => site.stack)?.stack;
  if (!stack) throw new Error('Falta dónde guarda el juego lo que reparte');
  const { bytes, labels } = assemble(source(stack), base + CODE_AT, { data: base + DATA_AT });
  if (CODE_AT + bytes.length > BLOCK_SIZE) throw new Error(`El código del reparto no cabe en su sitio: ocupa ${CODE_AT + bytes.length} bytes`);
  const block = new Uint8Array(BLOCK_SIZE);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, CODE_AT);
  return { block: { address: base, bytes: block }, sites: sites.map(({ name, at }) => ({ address: at, bytes: callTo(at, labels[name]) })) };
}
