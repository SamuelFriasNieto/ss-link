// El sonido a su ritmo aunque el juego vaya a otro (ADR 0021).
//
// Los juegos de DS hechos con las herramientas de Nintendo llevan en el ARM7 el mismo programa de sonido (documentado
// en github.com/pret/pokediamond, arm7/lib/src/SND_*.c). Una alarma le marca el compás, y en cada compás calcula a qué
// velocidad suena cada canal. Con el juego a 4×, aquí se hace que la alarma salte una cuarta parte de las veces y que
// cada canal suene cuatro veces más despacio: lo que sale, acelerado a 4×, es el sonido normal.
import type { RomPatch, SoundPacing } from '@ss-link/core';

/**
 * Dónde se escribe el ritmo: una palabra de la zona compartida del final de la RAM principal que los juegos no usan.
 * Con 0 (lo que hay al encender) el sonido va a 1×, así que la ROM cambiada funciona aunque nadie escriba nada.
 */
const PACE_ADDRESS = 0x023ff7f0;
const PACE_ONE = 0x100;

/** Donde viven el programa de sonido y sus datos: la memoria propia del ARM7. */
const inArm7Ram = (address: number) => address >= 0x037f8000 && address < 0x03810000;

/** La función que calcula el temporizador de un canal (`SND_CalcTimer`), reconocida por su huella. */
export interface KnownTimer {
  /** Sus primeras instrucciones, para encontrarla. */
  head: number[];
  /** Cuánto ocupa, en palabras: el sitio que hay para el código nuevo. */
  words: number;
  /** Qué instrucción llama a la tabla de tonos. Cambia de un juego a otro, así que no cuenta en la huella. */
  pitchTableCall: number;
  hash: number;
}

const NITRO_TIMER: KnownTimer = {
  head: [0xe92d4070, 0xe1a05000, 0xe2610000, 0xe3a04000],
  words: 71,
  pitchTableCall: 14,
  hash: 0x232fae04,
};

/** El aviso del compás (`mandar un 1 al programa de sonido`): sus instrucciones, y detrás a quién llama y con qué cola. */
const BEAT = [0xe59fc00c, 0xe59f000c, 0xe3a01001, 0xe3a02000, 0xe12fff1c];
/** Con lo que empieza casi cualquier función: `push {…}`. */
const PUSH = 0xe92d;
/** Cada cuánto salta la alarma del compás. */
const BEAT_PERIOD = 0xaa8;

// Lo que sustituye a `SND_CalcTimer`: hace lo mismo en menos sitio, multiplica por el ritmo y deja hueco para el compás.
const CALL_PITCH_TABLE = 12;
const BEAT_ENTRY = 37;
const ALARM_LITERAL = 53;
const SEND_LITERAL = 54;
const QUEUE_LITERAL = 55;
const CODE = [
  // r0 = temporizador de la muestra, r1 = tono (768 por octava) → r0 = temporizador del canal
  0xe92d4070, // push {r4, r5, r6, lr}
  0xe1a05000, // mov r5, r0
  0xe2610000, // rsb r0, r1, #0
  0xe3a04000, // mov r4, #0            octavas que baja
  0xe3500000, // cmp r0, #0
  0xb2800c03, // addlt r0, r0, #0x300
  0xb2444001, // sublt r4, r4, #1
  0xbafffffb, // blt -3
  0xe3500c03, // cmp r0, #0x300
  0xa2400c03, // subge r0, r0, #0x300
  0xa2844001, // addge r4, r4, #1
  0xaafffffb, // bge -3
  0xeb000000, // bl <tabla de tonos>   se completa con la dirección de cada juego
  0xe2800801, // add r0, r0, #0x10000
  0xe59f108c, // ldr r1, =ritmo
  0xe5911000, // ldr r1, [r1]
  0xe3510000, // cmp r1, #0
  0x03a01c01, // moveq r1, #0x100      sin ritmo escrito, 1×
  0xe0050591, // mul r5, r1, r5
  0xe3540000, // cmp r4, #0
  0xda000003, // ble +4
  0xe1b05085, // lsls r5, r5, #1
  0x2a000009, // bcs <máximo>
  0xe2544001, // subs r4, r4, #1
  0x1afffffb, // bne -3
  0xe0832590, // umull r2, r3, r0, r5
  0xe1a00c22, // lsr r0, r2, #24
  0xe1800403, // orr r0, r0, r3, lsl #8
  0xe2644000, // rsb r4, r4, #0
  0xe1a00430, // lsr r0, r0, r4
  0xe3500010, // cmp r0, #0x10
  0x33a00010, // movlo r0, #0x10
  0xe3500801, // cmp r0, #0x10000
  0x23a00801, // movhs r0, #0x10000    máximo
  0x22400001, // subhs r0, r0, #1
  0xe8bd4070, // pop {r4, r5, r6, lr}
  0xe12fff1e, // bx lr
  // El compás: ajusta cada cuánto salta la alarma y avisa al programa de sonido, como hacía el original.
  0xe59f1030, // ldr r1, =ritmo
  0xe5911000, // ldr r1, [r1]
  0xe3510000, // cmp r1, #0
  0x03a01c01, // moveq r1, #0x100
  0xe59f2024, // ldr r2, =periodo
  0xe0030291, // mul r3, r1, r2
  0xe1a03423, // lsr r3, r3, #8
  0xe59f201c, // ldr r2, =alarma
  0xe582301c, // str r3, [r2, #0x1c]   OSAlarm.period
  0xe59fc018, // ldr ip, =mandar mensaje
  0xe59f0018, // ldr r0, =cola
  0xe3a01001, // mov r1, #1
  0xe3a02000, // mov r2, #0
  0xe12fff1c, // bx ip
  PACE_ADDRESS,
  BEAT_PERIOD,
  0, // la alarma
  0, // a quién se manda el mensaje
  0, // a qué cola
];

const branch = (op: number, from: number, to: number) => (op | (((to - from - 8) >> 2) & 0xffffff)) >>> 0;

/** Huella (FNV-1a) de una función, sin contar la instrucción que cambia de un juego a otro. */
export function fingerprint(words: ArrayLike<number>, skip: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) {
    if (i === skip) continue;
    for (let b = 0; b < 32; b += 8) h = Math.imul(h ^ ((words[i] >>> b) & 0xff), 0x01000193);
  }
  return h >>> 0;
}

/** Las palabras del ARM7 de la ROM y dónde empieza, o null si la cabecera no cuadra. */
function arm7(rom: Uint8Array): { at: number; code: Uint32Array } | null {
  if (rom.length < 0x200) return null;
  const view = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
  const at = view.getUint32(0x30, true);
  const size = view.getUint32(0x3c, true);
  if (at + size > rom.length) return null;
  return { at, code: Uint32Array.from({ length: size >>> 2 }, (_, i) => view.getUint32(at + i * 4, true)) };
}

const matches = (code: Uint32Array, at: number, words: number[]) => words.every((w, i) => code[at + i] === w);
const findAll = (code: Uint32Array, words: number[]) => [...code.keys()].filter((i) => code[i] === words[0] && matches(code, i, words));

/**
 * Los compases reconocidos: el aviso, y la alarma que lo lanza. La alarma sale de donde el juego la pone en marcha, con
 * tres datos seguidos: a quién avisa, cada cuánto y la propia alarma.
 */
function findBeats(code: Uint32Array): { at: number; alarm: number; loadedAt: number }[] {
  const starts = findAll(code, [BEAT_PERIOD])
    .map((i) => ({ callback: code[i - 1], alarm: code[i + 1] }))
    .filter((s) => inArm7Ram(s.callback) && inArm7Ram(s.alarm));
  return findAll(code, BEAT).flatMap((at) => starts.filter((s) => isBeatOf(code, at, s.callback)).map((s) => ({ at, alarm: s.alarm, loadedAt: s.callback - at * 4 })));
}

/**
 * ¿Es ese aviso el que está en `callback` cuando el juego corre? Si lo es, la diferencia dice dónde se carga el
 * programa, y en la dirección a la que el aviso llama tiene que empezar una función.
 */
function isBeatOf(code: Uint32Array, at: number, callback: number): boolean {
  const loadedAt = callback - at * 4;
  return code[(code[at + BEAT.length] - loadedAt) / 4] >>> 16 === PUSH;
}

export function soundPacing(rom: Uint8Array, known = NITRO_TIMER): SoundPacing | null {
  const program = arm7(rom);
  if (!program) return null;
  const { at, code } = program;

  const timers = findAll(code, known.head).filter((i) => fingerprint(code.subarray(i, i + known.words), known.pitchTableCall) === known.hash);
  const beats = findBeats(code);
  if (timers.length !== 1 || beats.length !== 1) return null;
  const [timer] = timers;
  const [beat] = beats;
  // El ARM7 se carga por bloques. De una función se salta a la otra, así que tienen que estar en el mismo.
  if (!inArm7Ram(beat.loadedAt + timer * 4)) return null;

  const call = code[timer + known.pitchTableCall];
  if (call >>> 24 !== 0xeb) return null;
  const pitchTable = (timer + known.pitchTableCall + 2) * 4 + ((call << 8) >> 6);

  const words = [...CODE];
  words[CALL_PITCH_TABLE] = branch(0xeb000000, (timer + CALL_PITCH_TABLE) * 4, pitchTable);
  words[ALARM_LITERAL] = beat.alarm;
  words[SEND_LITERAL] = code[beat.at + BEAT.length];
  words[QUEUE_LITERAL] = code[beat.at + BEAT.length + 1];
  return {
    patches: [patch(at + timer * 4, words), patch(at + beat.at * 4, [branch(0xea000000, beat.at * 4, (timer + BEAT_ENTRY) * 4)])],
    pace: (slowdown) => ({ region: 'main', address: PACE_ADDRESS, bytes: bytesOf([Math.round(slowdown * PACE_ONE)]) }),
  };
}

function bytesOf(words: number[]): Uint8Array {
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  words.forEach((w, i) => view.setUint32(i * 4, w, true));
  return bytes;
}

const patch = (offset: number, words: number[]): RomPatch => ({ offset, bytes: bytesOf(words) });
