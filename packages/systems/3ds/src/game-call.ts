// Pide a un juego de 3DS que ejecute una de sus funciones, sin tocar el emulador (ADR 0028 y 0074). Una llamada que el
// juego hace en cada vuelta de su bucle principal se cambia por una a código nuestro, que mira un buzón, hace lo que se le
// haya pedido y sigue con lo que el juego iba a hacer. Se queda puesto: sin nada pedido, no cambia nada.
import type { Memory } from '@ss-link/core';
import { assemble, callTo } from './arm-asm';
import { CodeHooks, type Hooks } from './code-hooks';

export interface GameCall {
  func: number;
  /** Ocho como mucho, y ninguno con decimales: esos van en otros registros. */
  args: readonly number[];
  /**
   * Solo se llama si, en ese momento, en esa dirección sigue habiendo ese valor. Tiene que ser memoria que el juego no
   * suelte: leer una que ya no esté lo para.
   */
  onlyIf?: { address: number; value: number };
}

/** Dónde se engancha y dónde va lo nuestro. */
export interface CallPlace {
  /** El `bl` del bucle principal que se cambia, y a qué función llama. Esa función no puede recibir números con decimales. */
  site: number;
  to: number;
  /** `CALLER_SIZE` bytes que nadie más use: los de `programTails`, por ejemplo. */
  block: number;
}

const MAX_ARGS = 8;
const WORD = 4;
/**
 * Los campos del buzón, en palabras. `asked` y `done` van los primeros siempre, para que una versión de la app sepa si la
 * de un estado guardado dejó algo a medias. Si cambia algo más, el código cambia con ello.
 */
const BOX = { asked: 0, done: 1, func: 2, args: 3, ifAddress: 11, ifValue: 12, result: 13, scratch: 14 } as const;
const DATA = { mark: 0x4c435353, at: WORD, size: 15 * WORD }; // "SSCL"
const CODE_AT = DATA.at + DATA.size;

// Se entra con los datos de la función del juego en r0-r3, y así hay que dejárselos.
const CODE = `
  push {r0-r5, r12, lr}
  ldr r4, =box
  ldr r5, [r4, #asked]
  ldr r0, [r4, #done]
  cmp r0, r5
  beq out
  ldr r0, [r4, #ifAddress]    ; ¿hay condición?
  cmp r0, #0
  ldrne r0, [r0]
  ldrne r1, [r4, #ifValue]
  cmpne r0, r1
  movne r0, #0                ; no se cumple: no se llama
  bne finish
  sub sp, sp, #16
  ldr r0, [r4, #arg4]
  str r0, [sp]
  ldr r0, [r4, #arg5]
  str r0, [sp, #4]
  ldr r0, [r4, #arg6]
  str r0, [sp, #8]
  ldr r0, [r4, #arg7]
  str r0, [sp, #12]
  ldr r0, [r4, #arg0]
  ldr r1, [r4, #arg1]
  ldr r2, [r4, #arg2]
  ldr r3, [r4, #arg3]
  ldr r12, [r4, #func]
  blx r12
  add sp, sp, #16
finish:
  str r0, [r4, #result]
  str r5, [r4, #done]         ; lo último: desde aquí puede llegar otra
out:
  pop {r0-r5, r12, lr}
  b next`;

function hooksFor({ site, to, block }: CallPlace): Hooks {
  const fields = Object.fromEntries(Object.entries(BOX).map(([name, word]) => [name, word * WORD]));
  const args = Object.fromEntries(Array.from({ length: MAX_ARGS }, (_, i) => [`arg${i}`, (BOX.args + i) * WORD]));
  const { bytes } = assemble(CODE, block + CODE_AT, { ...fields, ...args, box: block + DATA.at, next: to });
  const all = new Uint8Array(CODE_AT + bytes.length);
  new DataView(all.buffer).setUint32(0, DATA.mark, true);
  all.set(bytes, CODE_AT);
  return { block: { address: block, bytes: all }, sites: [{ address: site, game: callTo(site, to), ours: callTo(site, block + CODE_AT) }] };
}

/** Lo que ocupa: la marca, el buzón y el código. */
export const CALLER_SIZE = hooksFor({ site: 0, to: 0, block: 0 }).block.bytes.length;

export class GameCaller {
  private readonly hooks: Hooks;
  private readonly code: CodeHooks;
  /** El número de la última llamada pedida, o 0. Empieza en uno cualquiera: un estado guardado puede traer los de otra vez. */
  private asked = 0;
  private next = 1 + Math.floor(Math.random() * 0x7fffffff);

  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    private readonly place: CallPlace,
  ) {
    this.hooks = hooksFor(place);
    this.code = new CodeHooks(memory, region, DATA);
  }

  /** Una palabra para las funciones que contestan escribiendo donde se les diga. Vale hasta que se pide otra llamada. */
  get scratch(): number {
    return this.at(BOX.scratch);
  }

  /**
   * Deja pedida una llamada, que el juego hará en cuanto avance. False, sin haber pedido nada, si hay otra a medias, si el
   * juego no es el esperado o si donde va lo nuestro hay otra cosa.
   */
  start(call: GameCall): boolean {
    if (call.args.length > MAX_ARGS) throw new Error(`A una función del juego se le pasan ${MAX_ARGS} datos como mucho`);
    const state = this.code.look(this.place.block, CALLER_SIZE);
    if (state === null || state === 'taken') return false;
    const [asked, done] = state === 'ours' ? [this.field(BOX.asked), this.field(BOX.done)] : [0, 0];
    // La puede haber pedido otro `GameCaller`, o venir en un estado guardado.
    if (asked !== done) return false;
    const box = new Uint32Array(DATA.size / WORD);
    if (this.next === asked) this.next++;
    box[BOX.asked] = this.next;
    // El de antes: el fotograma puede haber acabado con el juego entre leer uno y leer el otro.
    box[BOX.done] = done ?? 0;
    box[BOX.func] = call.func;
    box.set(
      call.args.map((v) => v >>> 0),
      BOX.args,
    );
    if (call.onlyIf) [box[BOX.ifAddress], box[BOX.ifValue]] = [call.onlyIf.address, call.onlyIf.value];
    const { site } = this.place;
    if (!this.code.keep({ address: site, length: WORD }, () => this.hooks, new Uint8Array(box.buffer))) return false;
    this.asked = this.next++;
    return true;
  }

  /** Si la última llamada sigue pendiente. Deja de estarlo al acabar, o si se carga un estado en el que no estaba pedida. */
  running(): boolean {
    return this.mine() && this.field(BOX.done) !== this.asked;
  }

  /**
   * Lo que ha contestado la última llamada, o null si sigue pendiente, si no se ha pedido ninguna o si se ha perdido al
   * cargar un estado o porque otro `GameCaller` ha pedido la suya. Es 0 si no se cumplía su condición.
   */
  result(): number | null {
    return this.mine() && this.field(BOX.done) === this.asked ? this.field(BOX.result) : null;
  }

  /** Si el buzón es nuestro y lo último que se pidió en él fue lo de este `GameCaller`. */
  private mine = () => this.asked !== 0 && this.code.look(this.place.block, CALLER_SIZE) === 'ours' && this.field(BOX.asked) === this.asked;
  private at = (field: number) => this.place.block + DATA.at + field * WORD;
  private field = (field: number) => this.memory.read(this.region, { address: this.at(field), length: WORD })?.u32(this.at(field)) ?? null;
}
