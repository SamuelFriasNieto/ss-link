// El sonido a su ritmo aunque el juego vaya a otro (ADR 0021).
//
// Muchos juegos de GBA llevan el programa de sonido de Nintendo (documentado en github.com/pret/pokeemerald, src/m4a_1.s).
// En cada fotograma da un compás: cuenta uno más (`m4aSoundVSync`) y mezcla las muestras que sonarán en el siguiente
// (`SoundMain`). Un temporizador las va sacando de un búfer que da la vuelta. Con el juego a 4×, aquí da un compás de cada
// cuatro fotogramas y el temporizador va cuatro veces más lento: lo que sale, acelerado a 4×, es el sonido normal.
//
// La otra parte son los cuatro canales del chip, que no pueden ir tan lentos: de eso se encarga el núcleo (ADR 0080).
import type { RomPatch, SoundPacing } from '@ss-link/core';

/**
 * El ritmo, en medios (2 = 1×): el juego entero va de medio en medio (ADR 0023). Está en lo alto de la RAM interna, entre las
 * pilas de la consola y el puntero del programa de sonido, donde los juegos no ponen nada. Con 0, lo que hay al encender,
 * el sonido va a 1×. En los tres bytes siguientes apunta nuestro código el ritmo que ha puesto, cuánto hace del último
 * compás y si toca mezclar.
 */
export const PACE_ADDRESS = 0x03007fe0;
const HALVES = 2;

const ROM_BASE = 0x0800_0000;
/** Con 32 MB, el final de la ROM lo tapa la partida de algunos cartuchos. */
const MAX_ROM = 0x0100_0000;
/** Dónde deja el juego el puntero a los datos de su sonido, y la marca con la que empiezan. */
const INFO = 0x03007ff0;
const IDENT = 0x68736d53;
/** Dónde empieza el búfer en esos datos, y lo que ocupa cada uno de los dos lados: `SoundMain` los carga detrás de la marca. */
const BUFFER = 0x350;
const BUFFER_SIZE = 0x630;

/** Las primeras instrucciones de las dos funciones (Thumb). `null`: carga una constante, la del comentario. */
type Head = readonly (number | null)[];
const MIX: Head = [null /* INFO */, 0x6800, null /* IDENT */, 0x6803, 0x429a, 0xd000, 0x4770, 0x3301, 0x6003];
const BEAT: Head = [null /* INFO */, 0x6800, null /* IDENT */, 0x6803, 0x1a9b, 0x2b01, null, 0x7901, 0x3901, 0x7101];
/** Las que cambiamos por un salto. Las repite nuestro código antes de volver a la siguiente. */
const REPLACED = 8;

/**
 * El código que se añade (ARM), y dónde vuelve a cada función. En `[pc, …]` están sus constantes, al final. Los datos del
 * sonido son: +4, los compases que faltan para que el búfer dé la vuelta; +0xB, los que tiene; +0x10, las muestras de cada uno.
 */
const paceCode = (beatRest: number, mixRest: number): number[] => [
  // El compás. Tiene que acabar con r0, r2 y r3 como los dejan las instrucciones que repite.
  0xe59f01b8, // ldr r0, =INFO
  0xe5900000, // ldr r0, [r0]
  0xe59f21b4, // ldr r2, =IDENT
  0xe5903000, // ldr r3, [r0]
  0xe0431002, // sub r1, r3, r2
  0xe3510001, // cmp r1, #1
  0x8a000045, // bhi <seguir>            el sonido está parado: lo ve la función original
  0xe92d40fd, // push {r0, r2, r3, r4, r5, r6, r7, lr}
  0xe1a04000, // mov r4, r0
  0xe59f519c, // ldr r5, =PACE_ADDRESS
  0xe5d56000, // ldrb r6, [r5]           el ritmo pedido
  0xe3560000, // cmp r6, #0
  0x03a06002, // moveq r6, #2
  0xe3a01301, // mov r1, #0x04000000
  0xe1a02086, // lsl r2, r6, #1
  0xe1c128bc, // strh r2, [r1, #0x8C]    los canales del chip, en cuartos (tools/core/mgba/LEEME.md)
  0xe5d47004, // ldrb r7, [r4, #4]
  0xe5d51001, // ldrb r1, [r5, #1]       el ritmo puesto
  0xe3510000, // cmp r1, #0
  0x03a01002, // moveq r1, #2
  0xe1510006, // cmp r1, r6
  0x1a000010, // bne <cambiar>
  0xe3560002, // cmp r6, #2
  0x0a000033, // beq <hecho>             a 1×, todo como en el original
  0xe3570000, // cmp r7, #0
  0x0a00000c, // beq <cambiar>           el juego acaba de encender el sonido, y ha puesto el temporizador a 1×
  0xe5d51002, // ldrb r1, [r5, #2]
  0xe2811002, // add r1, r1, #2          ha pasado un fotograma: dos medios
  0xe1510006, // cmp r1, r6
  0x35c51002, // strblo r1, [r5, #2]
  0x38bd40fd, // poplo {r0, r2, r3, r4, r5, r6, r7, lr}
  0x312fff1e, // bxlo lr                 aún no toca
  0xe0511006, // subs r1, r1, r6
  0xe1510006, // cmp r1, r6
  0x2afffffc, // bhs -2                  a medio ritmo tocan dos: el otro lo da la mezcla
  0xe5c51002, // strb r1, [r5, #2]
  0xe3570001, // cmp r7, #1
  0x1a000023, // bne <dar>
  0xea000018, // b <vuelta>
  // Cambiar de ritmo: el temporizador, y empezar una vuelta del búfer por lo que iba a sonar ahora.
  0xe5c56001, // strb r6, [r5, #1]
  0xe59f0124, // ldr r0, =280896         ciclos de un fotograma
  0xe5941010, // ldr r1, [r4, #0x10]
  0xef060000, // swi 6                   dividir
  0xe0010690, // mul r1, r0, r6
  0xe1a010a1, // lsr r1, r1, #1
  0xe2611000, // rsb r1, r1, #0
  0xe3a02301, // mov r2, #0x04000000
  0xe2822c01, // add r2, r2, #0x100
  0xe1c210b0, // strh r1, [r2]           cada cuánto sale una muestra
  0xe3570001, // cmp r7, #1
  0x9a00000c, // bls <vuelta>            ya está en su sitio
  0xe5940010, // ldr r0, [r4, #0x10]
  0xe5d4100b, // ldrb r1, [r4, #0xB]
  0xe0411007, // sub r1, r1, r7
  0xe2811001, // add r1, r1, #1
  0xe0020091, // mul r2, r1, r0
  0xe2843e35, // add r3, r4, #BUFFER
  0xe0822003, // add r2, r2, r3
  0xe5921630, // ldr r1, [r2, #BUFFER_SIZE]
  0xe5831630, // str r1, [r3, #BUFFER_SIZE]
  0xe4921004, // ldr r1, [r2], #4
  0xe4831004, // str r1, [r3], #4
  0xe2500004, // subs r0, r0, #4
  0xcafffff9, // bgt -5
  // Otra vuelta del búfer. El juego la empieza siempre al acabar un fotograma: si el ritmo no es entero, los compases de
  // la vuelta tienen que ser pares.
  0xe3a00001, // mov r0, #1
  0xe5c40004, // strb r0, [r4, #4]
  0xe3a00000, // mov r0, #0
  0xe5c50002, // strb r0, [r5, #2]
  0xe3a00e63, // mov r0, #BUFFER_SIZE
  0xe5941010, // ldr r1, [r4, #0x10]
  0xef060000, // swi 6
  0xe3160001, // tst r6, #1
  0x13c00001, // bicne r0, r0, #1
  0xe5c4000b, // strb r0, [r4, #0xB]
  0xe3a00001, // mov r0, #1              dar el compás
  0xe5c50003, // strb r0, [r5, #3]       y que se mezcle
  0xe8bd40fd, // pop {r0, r2, r3, r4, r5, r6, r7, lr}   hecho
  0xe59f1094, // ldr r1, =beatRest       seguir
  0xe12fff11, // bx r1

  // La mezcla: solo si ha habido compás.
  0xe59f007c, // ldr r0, =INFO
  0xe5900000, // ldr r0, [r0]
  0xe59f2078, // ldr r2, =IDENT
  0xe5903000, // ldr r3, [r0]
  0xe1520003, // cmp r2, r3
  0x1a000018, // bne <seguir>
  0xe59f106c, // ldr r1, =PACE_ADDRESS
  0xe5d1c001, // ldrb ip, [r1, #1]
  0xe35c0000, // cmp ip, #0
  0x135c0002, // cmpne ip, #2
  0x0a000013, // beq <seguir>            a 1×, siempre
  0xe5d1c003, // ldrb ip, [r1, #3]
  0xe35c0000, // cmp ip, #0
  0x012fff1e, // bxeq lr
  0xe3a0c000, // mov ip, #0
  0xe5c1c003, // strb ip, [r1, #3]
  0xe5d1c001, // ldrb ip, [r1, #1]
  0xe35c0001, // cmp ip, #1
  0x1a00000b, // bne <seguir>
  0xe52de004, // push {lr}               a medio ritmo, dos compases por fotograma: el primero, entero
  0xe28fe004, // add lr, pc, #4
  0xe59f103c, // ldr r1, =mixRest
  0xe12fff11, // bx r1
  0xe49de004, // pop {lr}
  0xe59f001c, // ldr r0, =INFO           y se cuenta el segundo
  0xe5900000, // ldr r0, [r0]
  0xe5d01004, // ldrb r1, [r0, #4]
  0xe2411001, // sub r1, r1, #1
  0xe5c01004, // strb r1, [r0, #4]
  0xe59f200c, // ldr r2, =IDENT
  0xe5903000, // ldr r3, [r0]
  0xe59f1014, // ldr r1, =mixRest        seguir
  0xe12fff11, // bx r1
  INFO,
  IDENT,
  PACE_ADDRESS,
  280896,
  beatRest,
  mixRest,
];
/** Dónde empieza la mezcla en ese código, en palabras. */
const MIX_CODE = 0x13c / 4;
const CODE_SIZE = 0x1d8;
/** Lo que se cambia al final de la ROM: el código y los cuatro bytes que dejan su CRC como estaba. */
const ROOM = CODE_SIZE + 4;

/** `ldr r1, [pc]; bx r1`, y a dónde. En un sitio múltiplo de 4. */
const jumpTo = (address: number) => bytesOf([0x47084900, address]);

export function soundPacing(rom: Uint8Array): SoundPacing | null {
  if (rom.length > MAX_ROM || rom.length % 4) return null;
  const view = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
  const mix = findFunction(view, MIX);
  const beat = findFunction(view, BEAT);
  if (mix === null || beat === null) return null;
  // Detrás de la marca van la mezcla en RAM, la línea de la pantalla y estas dos.
  const constants = ((mix + 8) & ~3) + (view.getUint16(mix + 4, true) & 0xff) * 4;
  if (word(view, constants + 12) !== BUFFER || word(view, constants + 16) !== BUFFER_SIZE) return null;

  const at = rom.length - ROOM;
  const room = rom.subarray(at);
  if (![0xff, 0].some((filler) => room.every((b) => b === filler))) return null;

  const code = ROM_BASE + at;
  const patches: RomPatch[] = [
    { offset: beat, bytes: jumpTo(code) },
    { offset: mix, bytes: jumpTo(code + MIX_CODE * 4) },
    { offset: at, bytes: bytesOf(paceCode(thumb(beat), thumb(mix))) },
  ].sort((a, b) => a.offset - b.offset);
  return {
    patches: [...patches, keepCrc(rom, patches)],
    pace: (slowdown) => ({ region: 'main', address: PACE_ADDRESS, bytes: Uint8Array.of(Math.round(slowdown * HALVES)) }),
  };

  /** Por dónde sigue una función, en Thumb. */
  function thumb(offset: number): number {
    return ROM_BASE + offset + REPLACED + 1;
  }
}

/**
 * Los últimos cuatro bytes de la ROM, para que su CRC-32 siga siendo el de siempre: mGBA reconoce por él los juegos de
 * Pokémon, y a los que no conoce los trata como modificados y les quita lo que ahorra trabajo mientras esperan.
 * El CRC de lo que cambia (el original XOR el cambiado) no depende del resto: basta con que acabe en 0.
 */
function keepCrc(rom: Uint8Array, patches: readonly RomPatch[]): RomPatch {
  const last = rom.length - 4;
  let crc = 0;
  let at = 0;
  const skipTo = (end: number) => {
    if (!crc) at = end;
    for (; at < end; at++) crc = (crc >>> 8) ^ CRC_TABLE[crc & 0xff];
  };
  for (const { offset, bytes } of patches) {
    skipTo(offset);
    for (const b of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ rom[at++] ^ b) & 0xff];
  }
  skipTo(last);
  return { offset: last, bytes: Uint8Array.from({ length: 4 }, (_, i) => rom[last + i] ^ (crc >>> (i * 8))) };
}

const CRC_TABLE = Int32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});

const word = (view: DataView, at: number) => (at + 4 <= view.byteLength ? view.getUint32(at, true) : null);

/** Dónde empieza la única función que empieza así y carga las dos constantes, o null. */
function findFunction(view: DataView, head: Head): number | null {
  /** La constante que carga un `ldr rX, [pc, #n]`. */
  const loaded = (at: number) => {
    const op = view.getUint16(at, true);
    return op >> 11 === 0b01001 ? word(view, ((at + 4) & ~3) + (op & 0xff) * 4) : null;
  };
  let found: number | null = null;
  for (let at = 0; at + head.length * 2 <= view.byteLength; at += 4) {
    if (view.getUint16(at + 2, true) !== head[1] || !head.every((op, i) => op === null || view.getUint16(at + i * 2, true) === op)) continue;
    if (loaded(at) !== INFO || loaded(at + 4) !== IDENT) continue;
    if (found !== null) return null;
    found = at;
  }
  return found;
}

function bytesOf(words: number[]): Uint8Array {
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  words.forEach((w, i) => view.setUint32(i * 4, w, true));
  return bytes;
}
