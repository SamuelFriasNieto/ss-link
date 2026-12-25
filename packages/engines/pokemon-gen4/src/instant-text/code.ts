// El texto de golpe (ADR 0068). Los nombres son los de github.com/pret/pokeheartgold. Cada texto lo pinta una tarea del
// juego, `RunTextPrinter`, que llama a `RenderFont` una vez por fotograma. Contesta si ha pintado una letra, si ha
// terminado o si toca esperar (el botón, una pausa, un sonido). Esa llamada salta a un bloque nuestro, que la repite
// mientras pinte letras. Lo demás lo sigue haciendo el juego con la última respuesta.
// El bloque lee un dato: a cero, hace lo mismo que el original.
import { MemoryView, type MemoryPiece } from '@ss-link/core';
import { assemble, CodeFinder, type Overlay } from '@ss-link/system-nds';
import { callTo } from '../exp-share/code';
import { type Alternative, findAlternative } from '../patterns';

export const BLOCK_SIZE = 0x80;
export const MARK = 0x58455453; // "STEX"
/** El dato: 1, encendido; 0, apagado. */
export const DATA_AT = 4;
const CODE_AT = 8;

interface TextReads {
  /** Dónde van, desde el principio de la huella, la llamada a `RenderFont` y la que copia la ventana a la pantalla. */
  call: number;
  copy: number;
  /** En la estructura del texto (`TextPrinter`): qué está haciendo (0, escribir) y cuánto falta para la letra siguiente. */
  state: number;
  delay: number;
}

/** En `RunTextPrinter`, desde que pone a cero el aviso. En Diamante y Perla la estructura mide 4 bytes menos. */
export const SHAPES = [
  { print: '2000 85e0 7d60 7da1 7de2 .... .... 1c20 .... .... 2800 d004 2801 d00e 2803 d003 bd10 6860 .... .... 69e2 2a00 d010', reads: { call: 16, copy: 36, state: 0x28, delay: 0x2a } },
  { print: '2000 8560 7c60 7ca1 7ce2 .... .... 1c20 .... .... 2800 d004 2801 d00e 2803 d003 bd10 6860 .... .... 69a2 2a00 d010', reads: { call: 16, copy: 36, state: 0x24, delay: 0x26 } },
] as const satisfies readonly Alternative<TextReads>[];

export interface TextSite {
  /** Dónde está la llamada que se cambia, y lo que hay ahí en el juego. */
  at: number;
  game: Uint8Array;
  render: number;
  copy: number;
  state: number;
  delay: number;
}

/** Null si la función no aparece justo una vez: en esa versión no se toca nada. */
export function findText({ base, code }: Overlay): TextSite | null {
  const finder = new CodeFinder(new MemoryView({ name: 'arm9', base, size: code.length }, code));
  const found = findAlternative<TextReads>(finder, SHAPES);
  if (!found) return null;
  const { call, copy: copyAt, state, delay } = found.reads;
  const at = found.at + call;
  const [render, copy] = [finder.callAt(at), finder.callAt(found.at + copyAt)];
  return render === null || copy === null ? null : { at, game: code.slice(at - base, at - base + 4), render, copy, state, delay };
}

// r4, el texto; r5, cuántas letras lleva; r6, si está encendido. Como mucho 255 letras por fotograma, para que un texto
// estropeado no cuelgue el juego: con más, contesta «una letra» y sigue en el siguiente.
const source = ({ state, delay }: TextSite): string => `
render_all:
  push {r4, r5, r6, lr}
  movs r4, r0
  movs r5, #0
  ldr r6, =data
  ldr r6, [r6]
next:
  cmp r6, #0
  beq letter
  movs r1, #${state}
  ldrb r0, [r4, r1]
  cmp r0, #0
  bne letter
  movs r1, #${delay}
  strb r0, [r4, r1]
letter:
  movs r0, r4
  ldr r3, =render
  blx r3
  cmp r6, #0
  beq out
  cmp r0, #0
  bne stop
  adds r5, #1
  cmp r5, #255
  bne next
  b out
stop:
  cmp r5, #0
  beq out
  movs r5, r0
  ldr r0, [r4, #4]
  ldr r3, =copy
  blx r3
  movs r0, r5
out:
  pop {r4, r5, r6, pc}
`;

export interface TextHook {
  /** Nuestro bloque, apagado. */
  block: MemoryPiece;
  /** El salto. */
  site: MemoryPiece;
}

/** El código para esta versión, colocado en `base` (múltiplo de 4). */
export function buildHook(site: TextSite, base: number): TextHook {
  const { bytes, labels } = assemble(source(site), base + CODE_AT, { data: base + DATA_AT, render: site.render | 1, copy: site.copy | 1 });
  if (CODE_AT + bytes.length > BLOCK_SIZE) throw new Error(`El código del texto no cabe en su sitio: ocupa ${CODE_AT + bytes.length} bytes`);
  const block = new Uint8Array(BLOCK_SIZE);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, CODE_AT);
  return { block: { address: base, bytes: block }, site: { address: site.at, bytes: callTo(site.at, labels.render_all) } };
}
