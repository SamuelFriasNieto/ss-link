// La experiencia de los que no combaten (ADR 0044) y el tope de nivel (ADR 0056), en el código del combate. Una función del
// juego (0x021CB294 en `IRAS` y en `IRBS`) calcula por cada rival una tabla con lo que gana cada uno del equipo, y otra la
// entrega. La cuenta tiene tres puntos que saltan a un bloque nuestro:
// - `count`: cuántos llevan Repartir Experiencia, que quita la mitad a los que luchan.
// - `bench`: ya está lo de los que lucharon, y falta ajustarlo al nivel de cada uno, al objeto y al intercambio.
// - `clip`: ya está ajustado, y falta el esfuerzo, que solo se da a quien gana algún punto.
// El bloque lee dos datos, la parte y el tope. Con los dos a cero hace lo mismo que el original.
import { MemoryView } from '@ss-link/core';
import { SHARE_BITS, shareFactor } from '@ss-link/family-pokemon';
import { assemble, callTo, CodeFinder, fingerprint, type Hooks, type HookSite, inRam, type Overlay } from '@ss-link/system-nds';

/** Lo que ocupa el bloque: la marca, los dos datos y el código. */
export const BLOCK_SIZE = 0xc0;
export const DATA_AT = 4;
export const DATA_SIZE = 8;
const CODE_AT = DATA_AT + DATA_SIZE;
export const MARK = 0x35505845; // "EXP5"

/** La parte (0, apagado) y el nivel del tope (null, sin tope), como los lee el código. */
export const dataOf = (percent: number, cap: number | null): Uint8Array => new Uint8Array(Uint32Array.of(shareFactor(percent), cap ?? 0).buffer);

/** Las huellas. `at`: cuántas instrucciones más allá están las dos que se cambian, o la llamada que se lee. */
export const PRINTS = {
  count: { print: '2800 d107 1c30 .... .... 28d8 d102 1c78 0400 0c07 1c60 0400 0c04', at: 7 },
  bench: { print: '1c60 0600 0e04 42bc d3ef 9804 1c40 0400 0c01 9104 9807 4281 d3d1 9807 2600 2800 d959', at: 13 },
  clip: { print: '.... .... 6020 1c70 0400 0c06 9807 4286 d3a5 9807 2400 2800 d914 270c 1c26', at: 9 },
  /** En la función que entrega: llama a la que da la experiencia de un nivel, `(especie, forma, nivel)`. */
  levelExp: { print: '68a8 6831 1c52 1847 4965 9007 0412 89a8 5c69 0c12 .... .... 4287 d200', at: 10 },
} as const;
/** Cuánto hay del primer punto a cada uno: son de la misma función, y comparten su sitio en la pila. */
const FROM_COUNT = { count: 0, bench: 0x118, clip: 0x1d4 } as const;
type Point = keyof typeof FROM_COUNT;
const POINTS = Object.keys(FROM_COUNT) as Point[];

/**
 * En la pila de la función: su equipo (punteros a cada uno), lo que toca a cada uno de los que lucharon y cuántos son. La
 * tabla está en `r5`: seis filas de 12 bytes que empiezan por los puntos.
 */
const STACK = { team: 0x04, each: 0x18, count: 0x1c };
const ROW = 12;
/** Un combatiente. */
const MON = { exp: 0x08, species: 0x0c, hp: 0x10, level: 0x18, form: 0x141 };
/** Lo que `clip` guarda en la pila. */
const PUSHED = 8;

// Se llega con `bl`: la función del juego ya ha guardado `lr`. Cada parte acaba con lo que hacían las dos instrucciones a las
// que sustituye, y solo cambia registros que el juego no usa después.
const SOURCE = `
; r7: los que llevan el objeto hasta ahora. Uno más, salvo si ya cobra todo el equipo.
count:
  adds r0, r7, #1
  ldr r1, =factor
  ldr r1, [r1]
  cmp r1, #0
  beq count_out
  movs r0, r7
count_out:
  lsls r0, r0, #16
  bx lr
; A quien sigue en pie y no ha ganado nada, su parte.
bench:
  ldr r3, =factor
  ldr r3, [r3]
  cmp r3, #0
  beq bench_out
  ldr r0, [sp, #${STACK.each}]
  muls r3, r0
  lsrs r3, r3, #${SHARE_BITS}
  bne bench_start
  movs r3, #1
bench_start:
  ldr r2, [sp, #${STACK.team}]
  ldr r1, [sp, #${STACK.count}]
  movs r6, r5
bench_next:
  cmp r1, #0
  beq bench_out
  ldr r0, [r6]
  cmp r0, #0
  bne bench_skip
  ldr r0, [r2]
  ldrh r0, [r0, #${MON.hp}]
  cmp r0, #0
  beq bench_skip
  str r3, [r6]
bench_skip:
  adds r6, #${ROW}
  adds r2, #4
  subs r1, #1
  b bench_next
bench_out:
  ldr r0, [sp, #${STACK.count}]
  movs r6, #0
  bx lr
; Como mucho, lo que falta para el tope. A quien ya está en él, nada.
clip:
  ldr r0, =cap
  ldr r0, [r0]
  cmp r0, #0
  bne clip_start
  ldr r0, [sp, #${STACK.count}]
  movs r4, #0
  bx lr
clip_start:
  push {r5, lr}
  ldr r6, [sp, #${STACK.team + PUSHED}]
  ldr r7, [sp, #${STACK.count + PUSHED}]
clip_next:
  cmp r7, #0
  beq clip_out
  ldr r0, [r5]
  cmp r0, #0
  beq clip_skip
  ldr r4, [r6]
  ldr r2, =cap
  ldr r2, [r2]
  ldrb r0, [r4, #${MON.level}]
  cmp r0, r2
  bhs clip_none
  ldr r1, =form
  ldrb r1, [r4, r1]
  ldrh r0, [r4, #${MON.species}]
  ldr r3, =levelExp
  blx r3
  ldr r1, [r4, #${MON.exp}]
  subs r0, r0, r1
  ldr r1, [r5]
  cmp r1, r0
  bls clip_skip
  str r0, [r5]
  b clip_skip
clip_none:
  movs r0, #0
  str r0, [r5]
clip_skip:
  adds r5, #${ROW}
  adds r6, #4
  subs r7, #1
  b clip_next
clip_out:
  ldr r0, [sp, #${STACK.count + PUSHED}]
  movs r4, #0
  pop {r5, pc}
`;

export interface ExpCode {
  sites: (HookSite & { name: Point })[];
  /** La función que da la experiencia de un nivel. */
  levelExp: number;
}

/** Los tres puntos y la función en el código del combate, o null si algo no aparece justo una vez y en su sitio. */
export function findSites({ base, code }: Overlay): ExpCode | null {
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const find = (name: keyof typeof PRINTS) => {
    const at = finder.only(fingerprint(PRINTS[name].print));
    return at === null ? null : at + PRINTS[name].at * 2;
  };
  const [first, call] = [find('count'), find('levelExp')];
  const levelExp = call === null ? null : finder.callAt(call);
  if (first === null || levelExp === null || !inRam(levelExp)) return null;
  if (!POINTS.every((name) => find(name) === first + FROM_COUNT[name])) return null;
  const sites = POINTS.map((name) => {
    const at = first + FROM_COUNT[name];
    return { name, at, game: code.slice(at - base, at - base + 4) };
  });
  return { sites, levelExp: levelExp & ~1 };
}

/** El código para esta versión, colocado en `base` (múltiplo de 4). */
export function buildHooks({ sites, levelExp }: ExpCode, base: number): Hooks {
  const { bytes, labels } = assemble(SOURCE, base + CODE_AT, { factor: base + DATA_AT, cap: base + DATA_AT + 4, form: MON.form, levelExp: levelExp | 1 });
  if (CODE_AT + bytes.length > BLOCK_SIZE) throw new Error(`El código de la experiencia no cabe en su sitio: ocupa ${CODE_AT + bytes.length} bytes`);
  const block = new Uint8Array(BLOCK_SIZE);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, CODE_AT);
  return { block: { address: base, bytes: block }, sites: sites.map(({ name, at }) => ({ address: at, bytes: callTo(at, labels[name]) })) };
}
