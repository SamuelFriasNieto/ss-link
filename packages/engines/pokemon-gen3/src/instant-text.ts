// El texto de golpe (ADR 0068). El juego pinta cada letra con `RenderFont`, una vez por fotograma. Con la opción puesta,
// su principio salta a un bloque nuestro que la repite hasta que el texto se acaba o se para él solo: el botón, las pausas
// y los sonidos siguen siendo suyos. El bloque va en el hueco del final de la ROM, que los estados guardados no llevan.
import type { Memory, MemoryPiece, Unavailable } from '@ss-link/core';
import { unavailable } from '@ss-link/core';
import type { InstantText } from '@ss-link/family-pokemon';
import type { Texts } from './texts';
import type { GameVersion } from './versions';

const ROM = 0x0800_0000;
/** Dónde va el bloque. Lo que se ponga en ese hueco no se puede pisar: los amigos en el mapa van desde `0x08F00000` (`overworld/code.ts`), y los últimos 476 bytes son del sonido (`system-gba`). */
export const BLOCK = 0x08ff_f000;
/** Cómo empiezan `RenderFont` y `CopyWindowToVram`. Lo primero es lo que se cambia por el salto. */
const RENDER = [0xb510, 0x1c04, 0x7961, 0x4808];
const COPY = [0xb570, 0xb083, 0x0600, 0x0e00];
/** Desde `RenderFont`, su constante con el puntero a la tabla de las letras. */
const FONTS = 0x28;

/**
 * El bloque (Thumb): lo que hace `RenderFont`, repetido mientras pinte letras, 255 como mucho. `r4` es el texto (0x1C, por
 * dónde va; 0x1E, la espera hasta la letra siguiente) y `r5`, las letras pintadas. Los textos que el juego ya pinta de
 * golpe usan uno que está antes que los demás (`printers`): esos, como siempre.
 */
const block = (printers: number, fonts: number, copyWindow: number): number[] => [
  0xb530, // push {r4, r5, lr}
  0x1c04, // adds r4, r0, #0
  0x2500, // movs r5, #0
  0x4816, // ldr r0, =printers          <otra>
  0x4284, // cmp r4, r0
  0xd303, // blo <pintar>
  0x7f20, // ldrb r0, [r4, #0x1C]
  0x2800, // cmp r0, #0
  0xd100, // bne <pintar>
  0x77a0, // strb r0, [r4, #0x1E]       pintando letras: sin espera
  0x7961, // ldrb r1, [r4, #5]          <pintar> lo de `RenderFont`: la función de esa letra
  0x004a, // lsls r2, r1, #1
  0x1852, // adds r2, r2, r1
  0x0092, // lsls r2, r2, #2
  0x4811, // ldr r0, =fonts
  0x6800, // ldr r0, [r0]
  0x5881, // ldr r1, [r0, r2]
  0x1c20, // adds r0, r4, #0
  0xf000,
  0xf819, // bl <bx r1>
  0x0400, // lsls r0, r0, #16
  0x0c00, // lsrs r0, r0, #16
  0x2802, // cmp r0, #2                 no ha pintado nada: sigue leyendo
  0xd0ea, // beq <otra>
  0x490b, // ldr r1, =printers
  0x428c, // cmp r4, r1
  0xd30e, // blo <salir>
  0x2800, // cmp r0, #0                 ha pintado una letra
  0xd103, // bne <parado>
  0x3501, // adds r5, #1
  0x2dff, // cmp r5, #255
  0xd3e2, // blo <otra>
  0xe008, // b <salir>
  0x2d00, // cmp r5, #0                 <parado> el juego solo enseña la ventana si lo último es una letra
  0xd006, // beq <salir>
  0x1c05, // adds r5, r0, #0
  0x7920, // ldrb r0, [r4, #4]
  0x2102, // movs r1, #2
  0x4a06, // ldr r2, =copyWindow
  0xf000,
  0xf805, // bl <bx r2>
  0x1c28, // adds r0, r5, #0
  0xbc30, // pop {r4, r5}               <salir>
  0xbc02, // pop {r1}
  0x4708, // bx r1
  0x4708, // bx r1
  0x4710, // bx r2
  0x46c0, // nop
  ...words(printers, fonts, copyWindow | 1),
];
/** `ldr r1, [pc]; bx r1`, y a dónde. */
const jump = [0x4900, 0x4708, ...words(BLOCK | 1)];

export interface InstantTextDeps {
  memory: Memory;
  region: string;
  version: GameVersion;
  texts: Texts;
}

export class GameInstantText implements InstantText {
  constructor(private readonly deps: InstantTextDeps) {}

  apply(on: boolean): true | Unavailable {
    const { memory, region, version, texts } = this.deps;
    const at = version.functions.renderFont;
    const read = (address: number, length: number) => memory.read(region, { address, length })?.raw ?? null;
    const now = read(at, RENDER.length * 2);
    if (!now) return true; // antes del primer fotograma no hay memoria: tampoco textos
    const [game, ours] = [bytes(RENDER), bytes(jump)];
    const cannot = unavailable(texts.noInstantText);
    if (!same(now, game) && !same(now, ours)) return cannot;
    const code = this.code(read);
    const there = code && read(BLOCK, code.length);
    if (!there) return cannot;
    const pieces: MemoryPiece[] = [];
    // El bloque se queda también apagado: un estado guardado a mitad de él tiene que poder seguir.
    if (!same(there, code)) {
      if (there.some((b) => b !== 0xff)) return cannot; // ahí hay algo: no es el juego que conocemos
      pieces.push({ address: BLOCK, bytes: code });
    }
    const wanted = on ? ours : game;
    if (!same(now, wanted)) pieces.push({ address: at, bytes: wanted });
    if (pieces.length) memory.writeCode(region, pieces);
    return true;
  }

  /** El bloque de este juego, o null si lo que necesita no está donde dicen los datos. */
  private code(read: (address: number, length: number) => Uint8Array | null): Uint8Array | null {
    const { functions, namedAt } = this.deps.version;
    const word = (address: number) => {
      const raw = read(address, 4);
      return raw && new DataView(raw.buffer, raw.byteOffset, 4).getUint32(0, true);
    };
    const copy = read(functions.copyWindow, COPY.length * 2);
    const printers = word(ROM + namedAt.textPrinters);
    const fonts = word(functions.renderFont + FONTS);
    return copy && same(copy, bytes(COPY)) && printers && fonts ? bytes(block(printers, fonts, functions.copyWindow)) : null;
  }
}

function words(...values: number[]): number[] {
  return values.flatMap((v) => [v & 0xffff, v >>> 16]);
}
const bytes = (halves: readonly number[]) => new Uint8Array(Uint16Array.from(halves).buffer);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
