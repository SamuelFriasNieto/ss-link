// El sonido a su ritmo aunque el juego vaya a otro (ADR 0021).
//
// Los juegos de DS hechos con las herramientas de Nintendo llevan en el ARM7 el mismo programa de sonido (documentado
// en github.com/pret/pokediamond, arm7/lib/src/SND_*.c). Una alarma le marca el compás, y en cada compás calcula a qué
// velocidad suena cada canal. Con el juego a 4×, aquí se hace que la alarma salte una cuarta parte de las veces y que
// cada canal suene cuatro veces más despacio: lo que sale, acelerado a 4×, es el sonido normal.
//
// La velocidad de un canal es un temporizador de 16 bits, y los canales de onda cuadrada (la mayoría de los golpes y los
// graves de los efectos) lo tienen largo, porque solo dan 8 pasos por ciclo: frenados, no cabría y sonarían más agudos.
// Por eso aquí tocan la misma onda como una muestra de 32 pasos, con un temporizador cuatro veces más corto.
//
// Los gritos de Blanco y Negro no son notas del programa: el juego los pone en un canal con su temporizador ya calculado,
// y en combate se lo cambia cuando ya suenan. Ahí se frenan esas dos órdenes (#380).
import type { RomPatch, SoundPacing } from '@ss-link/core';

/**
 * Dónde se escribe el ritmo: una palabra de la zona compartida del final de la RAM principal que los juegos no usan.
 * Con 0 (lo que hay al encender) el sonido va a 1×, así que la ROM cambiada funciona aunque nadie escriba nada.
 */
const PACE_ADDRESS = 0x023ff7f0;
const PACE_ONE = 0x100;

/** Donde viven el programa de sonido y sus datos: la memoria propia del ARM7. */
const inArm7Ram = (address: number) => address >= 0x037f8000 && address < 0x03810000;

/** Una función del programa de sonido, reconocida por su huella. */
interface KnownFunction {
  /** Sus primeras instrucciones, para encontrarla. */
  head: number[];
  /** Cuánto ocupa, en palabras: el sitio que hay para el código nuevo. */
  words: number;
  /** Sin contar las palabras que cambian de un juego a otro (`timerVaries`, `squareVaries`). */
  hash: number;
}

/** Una versión del programa de sonido: hace siempre lo mismo, pero cada compilador lo dejó de una forma. */
export interface KnownDriver {
  /** `SND_CalcTimer`: el temporizador de un canal, a partir de su tono. `pitchTable`: la palabra en la que llama a la tabla de tonos. */
  timer: KnownFunction & { pitchTable: number };
  /** `SND_SetupChannelPsg`: pone a sonar un canal de onda cuadrada. En qué palabra llama a la atenuación, y en cuáles están sus datos. */
  square: KnownFunction & { decay: number; masterPan: number; channels: number; volumes: number; pans: number };
  /**
   * El aviso del compás (`mandar un 1 al programa de sonido`): sus instrucciones, y detrás a quién llama (en la palabra
   * `send`) y con qué cola. La primera carga la primera de esas dos palabras: pasa a nuestro código, y en su sitio va el salto.
   */
  beat: { code: number[]; send: number };
  /** Quien pide el tono: la instrucción con la que carga los bits que quita a las ondas cuadradas. */
  bits: number;
  /** Lo que hace el programa justo antes de poner a sonar un canal de onda cuadrada con el tono que ha calculado. */
  beforeSquare: number[];
  /**
   * La orden con la que el juego pone una muestra en un canal sin pasar por `SND_CalcTimer`, si en ese juego hay que
   * frenarla. Acaba en dos saltos (`DIRECT_CODE`): a quien la pone en el canal y al final de la orden.
   */
  direct?: KnownFunction;
  /** La orden con la que cambia el temporizador de canales que ya suenan. Va siempre con `direct`: con una sola, el grito cambiaría de velocidad a medias. */
  retune?: KnownFunction;
}
const DIRECT_CODE = 30;
const directVaries = [DIRECT_CODE, DIRECT_CODE + 1];
const timerVaries = ({ pitchTable }: KnownDriver['timer']) => [pitchTable];
const squareVaries = ({ decay, masterPan, channels, volumes, pans }: KnownDriver['square']) => [decay, masterPan, channels, volumes, pans];

/** La onda cuadrada, igual en los juegos de 2008 en adelante. */
const LATER_SQUARE: KnownDriver['square'] = {
  head: [0xe92d40f8, 0xe59f408c, 0xe1a07001, 0xe594c000],
  words: 43,
  decay: 23,
  masterPan: 38,
  channels: 39,
  volumes: 40,
  pans: 41,
  hash: 0xff592525,
};

const DRIVERS: KnownDriver[] = [
  // HeartGold, SoulSilver y Platino.
  {
    timer: { head: [0xe92d4070, 0xe1a05000, 0xe2610000, 0xe3a04000], words: 71, pitchTable: 14, hash: 0x232fae04 },
    square: LATER_SQUARE,
    beat: { code: [0xe59fc00c, 0xe59f000c, 0xe3a01001, 0xe3a02000, 0xe12fff1c], send: 5 },
    bits: 0x059f10d8,
    beforeSquare: [0xe58d1004, 0xe5981044, 0xe1a03443],
  },
  // Diamante, hecho con unas herramientas anteriores (#271).
  {
    timer: { head: [0xe92d4030, 0xe24dd004, 0xe1a05000, 0xe3a04000], words: 73, pitchTable: 15, hash: 0x3816d8cc },
    square: {
      head: [0xe92d40f0, 0xe24dd004, 0xe1a07001, 0xe1a06003],
      words: 46,
      decay: 25,
      masterPan: 42,
      channels: 44,
      volumes: 43,
      pans: 41,
      hash: 0x7deeadc1,
    },
    beat: { code: [0xe59f000c, 0xe3a01001, 0xe3a02000, 0xe59fc004, 0xe12fff1c], send: 6 },
    bits: 0x059f10dc,
    beforeSquare: [0xe5991044, 0xe20320ff, 0xe1a03443],
  },
  // Blanco y Negro (#348). El temporizador ocupa justo lo que el código nuevo, contando su dato del final.
  {
    timer: { head: [0xe92d4070, 0xe3a04000, 0xe1a06000, 0xe2610000], words: 70, pitchTable: 15, hash: 0x8c5c4c6f },
    square: LATER_SQUARE,
    beat: { code: [0xe59f000c, 0xe59fc00c, 0xe3a01001, 0xe3a02000, 0xe12fff1c], send: 6 },
    bits: 0x059f10c4,
    beforeSquare: [0xe58d1004, 0xe5981044, 0xe1a03443],
    direct: { head: [0xe59d3030, 0xe59d0024, 0xe1a01803, 0xe59d202c], words: 32, hash: 0x413cefe9 },
    retune: { head: [0xe59d6028, 0xe59d5024, 0xe3a07000, 0xea000006], words: 16, hash: 0x708e1199 },
  },
];

/** En qué registro lleva el canal quien pide su tono: depende de cómo se compiló el juego (r5 en HeartGold y Diamante, r4 en Platino, Blanco y Negro). */
const CHANNEL_REGISTERS = [4, 5];
/** Lo que hace luego: si el canal es de onda cuadrada, quita dos bits al resultado. */
const afterTone = (channelIn: number, bits: number) => [0xe5d01001 | (channelIn << 16), 0xe3510001, bits, 0x00000001].map((w) => w >>> 0);
const AFTER_TONE_WORDS = 4;
/** Con lo que empieza casi cualquier función: `push {…}`. */
const PUSH = 0xe92d;
/** Cada cuánto salta la alarma del compás. */
const BEAT_PERIOD = 0xaa8;
const CALL = 0xeb000000;
const JUMP = 0xea000000;
const NOTHING = 0xe1a00000;

/**
 * Lo que sustituye a `SND_CalcTimer`: hace lo mismo en menos sitio y multiplica por el ritmo. Detrás van el compás y la
 * onda cuadrada dibujada.
 */
function timerCode(to: { pitchTable: number; beat: number; alarm: number; moved: { code: number; data: number }; channelIn: number }, at: number): number[] {
  return [
    // r0 = temporizador de la muestra, r1 = tono (768 por octava), r4 o r5 (`channelIn`) = canal → r0 = temporizador del canal
    0xe92d4070, // push {r4, r5, r6, lr}
    (0xe5d06001 | (to.channelIn << 16)) >>> 0, // ldrb r6, [canal, #1]  de qué tipo es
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
    branch(CALL, at + 13 * 4, to.pitchTable), // bl <tabla de tonos>
    0xe2800801, // add r0, r0, #0x10000
    0xe59f1088, // ldr r1, =ritmo
    0xe5911000, // ldr r1, [r1]
    0xe3510000, // cmp r1, #0
    0x03a01c01, // moveq r1, #0x100      sin ritmo escrito, 1×
    0xe3560001, // cmp r6, #1
    0x01a01121, // lsreq r1, r1, #2      onda cuadrada: 32 pasos por ciclo en vez de 8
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
    // El compás: ajusta cada cuánto salta la alarma y sigue donde estaba, avisando al programa de sonido.
    0xe59f1024, // ldr r1, =ritmo
    0xe5911000, // ldr r1, [r1]
    0xe3510000, // cmp r1, #0
    0x03a01c01, // moveq r1, #0x100
    0xe59f2018, // ldr r2, =periodo
    0xe0030291, // mul r3, r1, r2
    0xe1a03423, // lsr r3, r3, #8
    0xe59f2010, // ldr r2, =alarma
    0xe582301c, // str r3, [r2, #0x1c]   OSAlarm.period
    to.moved.code, // la instrucción que se quita del aviso, que carga su dato de tres palabras más allá del salto
    branch(JUMP, at + 50 * 4, to.beat + 4), // b <el resto del aviso>
    PACE_ADDRESS,
    BEAT_PERIOD,
    to.alarm,
    to.moved.data,
    // Las ondas cuadradas: 8 palabras seguidas son un ciclo. Empezando en la palabra n, quedan 7 - n bajas y n + 1 altas,
    // que es justo el ciclo n del chip.
    ...Array<number>(7).fill(0x81818181),
    ...Array<number>(8).fill(0x7f7f7f7f),
  ];
}
const BEAT_CODE = 40;
const WAVES = 55;

/**
 * Lo que sustituye a `SND_SetupChannelPsg`: pone a sonar la onda cuadrada como una muestra en bucle de 32 pasos. Cuando el
 * juego la pide a mano entra por el principio, con un temporizador para 8 pasos; el programa de sonido, por `SQUARE_CODE`.
 */
function squareCode(to: { decay: number; channels: number; masterPan: number; waves: number }, at: number): number[] {
  return [
    // r0 = canal, r1 = ciclo, r2 = volumen, r3 = divisor, [sp] = temporizador, [sp, #4] = paneo
    0xe59dc000, // ldr ip, [sp]
    0xe1a0c12c, // lsr ip, ip, #2
    0xe58dc000, // str ip, [sp]
    0xe92d40f0, // push {r4, r5, r6, r7, lr}
    0xe59f4088, // ldr r4, =canales
    0xe59d5018, // ldr r5, [sp, #0x18]
    0xe0846000, // add r6, r4, r0
    0xe5c65004, // strb r5, [r6, #4]     el paneo que pidió el juego
    0xe5c62014, // strb r2, [r6, #0x14]  y el volumen
    0xe59fc078, // ldr ip, =paneo general
    0xe59cc000, // ldr ip, [ip]
    0xe35c0000, // cmp ip, #0
    0xa1a0500c, // movge r5, ip
    0xe1a07403, // lsl r7, r3, #8
    0xe1877805, // orr r7, r7, r5, lsl #16
    0xe3877302, // orr r7, r7, #0x8000000  muestra de 8 bits, en bucle
    0xe3a06301, // mov r6, #0x4000000
    0xe2866b01, // add r6, r6, #0x400
    0xe0866200, // add r6, r6, r0, lsl #4  los registros del canal
    0xe59fc054, // ldr ip, =ondas
    0xe08cc101, // add ip, ip, r1, lsl #2
    0xe586c004, // str ip, [r6, #4]
    0xe5944000, // ldr r4, [r4]
    0xe3540000, // cmp r4, #0
    0xda000003, // ble +4
    0xe1a00002, // mov r0, r2
    0xe1a01005, // mov r1, r5
    branch(CALL, at + 27 * 4, to.decay), // bl <atenuación del sonido envolvente>
    0xe1a02000, // mov r2, r0
    0xe1877002, // orr r7, r7, r2
    0xe5867000, // str r7, [r6]
    0xe59d0014, // ldr r0, [sp, #0x14]
    0xe2600801, // rsb r0, r0, #0x10000
    0xe1c600b8, // strh r0, [r6, #8]
    0xe3a00000, // mov r0, #0
    0xe1c600ba, // strh r0, [r6, #0xa]   el bucle, desde el principio
    0xe3a00008, // mov r0, #8
    0xe586000c, // str r0, [r6, #0xc]    y de 8 palabras
    0xe8bd40f0, // pop {r4, r5, r6, r7, lr}
    0xe12fff1e, // bx lr
    to.channels,
    to.masterPan,
    to.waves,
  ];
}
const SQUARE_CODE = 3;

/**
 * Lo que sustituye a la orden de poner una muestra en un canal: saca de sus cuatro palabras lo mismo que el original y
 * multiplica el temporizador por el ritmo. Usa los registros que la orden puede perder (r5 a r9 y r11), y ocupa justo su
 * sitio: los dos saltos del final se quedan como están.
 */
const directCode = (): number[] => [
  // [sp, #0x24] = canal y temporizador, [sp, #0x28] = muestra, [sp, #0x2c] = largo, divisor y volumen,
  // [sp, #0x30] = principio del bucle, paneo, formato y repetición
  0xe59d3030, // ldr r3, [sp, #0x30]
  0xe59d0024, // ldr r0, [sp, #0x24]
  0xe59d202c, // ldr r2, [sp, #0x2c]
  0xe1a05803, // lsl r5, r3, #16
  0xe1a05825, // lsr r5, r5, #16       principio del bucle
  0xe1a06502, // lsl r6, r2, #10
  0xe1a06526, // lsr r6, r6, #10       largo
  0xe1a07c22, // lsr r7, r2, #24
  0xe207707f, // and r7, r7, #0x7f     volumen
  0xe1a08b22, // lsr r8, r2, #22
  0xe2088003, // and r8, r8, #3        divisor
  0xe1a09820, // lsr r9, r0, #16       temporizador
  0xe3a0c509, // mov ip, #0x2400000
  0xe51cc810, // ldr ip, [ip, #-0x810] ritmo (`PACE_ADDRESS`)
  0xe35c0000, // cmp ip, #0
  0x1009099c, // mulne r9, ip, r9      sin ritmo escrito, 1×
  0x11a09429, // lsrne r9, r9, #8
  0xe3590801, // cmp r9, #0x10000
  0x23a09801, // movhs r9, #0x10000    máximo
  0x22499001, // subhs r9, r9, #1
  0xe1a0b823, // lsr fp, r3, #16
  0xe20bb07f, // and fp, fp, #0x7f     paneo
  0xe88d0be0, // stm sp, {r5, r6, r7, r8, r9, fp}
  0xe200000f, // and r0, r0, #0xf      canal
  0xe59d1028, // ldr r1, [sp, #0x28]
  0xe3c1133e, // bic r1, r1, #0xf8000000
  0xe1a02c23, // lsr r2, r3, #24
  0xe2022003, // and r2, r2, #3        formato
  0xe1a03d23, // lsr r3, r3, #26
  0xe2033003, // and r3, r3, #3        repetición
];

/**
 * Lo que sustituye a la orden de cambiar el temporizador de unos canales: lo multiplica por el ritmo y lo escribe en el
 * chip él mismo, en vez de llamar a la función que lo hace. El salto del final se queda como está.
 * Vale para muestras: una onda cuadrada o un ruido puestos a mano no van frenados, y aquí cambiarían de tono. No se ha
 * visto que el juego lo haga.
 */
const retuneCode = (): number[] => [
  // [sp, #0x24] = qué canales, un bit cada uno, [sp, #0x28] = temporizador
  0xe59d1028, // ldr r1, [sp, #0x28]
  0xe1dd52b4, // ldrh r5, [sp, #0x24]
  0xe3a0c509, // mov ip, #0x2400000
  0xe51cc810, // ldr ip, [ip, #-0x810] ritmo (`PACE_ADDRESS`)
  0xe35c0000, // cmp ip, #0
  0x1001019c, // mulne r1, ip, r1      sin ritmo escrito, 1×
  0x11a01421, // lsrne r1, r1, #8
  0xe2711801, // rsbs r1, r1, #0x10000 el chip cuenta hacia arriba
  0xd3a01001, // movle r1, #1          el más lento
  0xe3a00301, // mov r0, #0x4000000
  0xe2800b01, // add r0, r0, #0x400
  0xe1b050a5, // lsrs r5, r5, #1
  0x21c010b8, // strhhs r1, [r0, #8]
  0xe2800010, // add r0, r0, #0x10
  0x1afffffb, // bne -3
];

/** Un salto de `from` a `to`, en bytes. */
function branch(op: number, from: number, to: number): number {
  return (op | (((to - from - 8) >> 2) & 0xffffff)) >>> 0;
}

/** Huella (FNV-1a) de una función, sin contar las palabras que cambian de un juego a otro. */
export function fingerprint(words: ArrayLike<number>, varies: number[]): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) {
    if (varies.includes(i)) continue;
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

// Todo lo que sigue cuenta en palabras desde el principio del ARM7.
const matches = (code: Uint32Array, at: number, words: number[]) => words.every((w, i) => code[at + i] === w);
const findAll = (code: Uint32Array, words: number[]) => [...code.keys()].filter((i) => code[i] === words[0] && matches(code, i, words));
/** A dónde llama la instrucción de `at`, o null si no es una llamada. */
const callee = (code: Uint32Array, at: number) => (code[at] >>> 24 === 0xeb ? at + 2 + ((code[at] << 8) >> 8) : null);
const callsTo = (code: Uint32Array, to: number) => [...code.keys()].filter((i) => callee(code, i) === to);
/** Si hay uno y solo uno, ese. */
const single = <T>(found: T[]): T | null => (found.length === 1 ? found[0] : null);

const findFunction = (code: Uint32Array, f: KnownFunction, varies: number[]) =>
  single(findAll(code, f.head).filter((i) => fingerprint(code.subarray(i, i + f.words), varies) === f.hash));

/**
 * Los compases reconocidos: el aviso, y la alarma que lo lanza. La alarma sale de donde el juego la pone en marcha, con
 * tres datos seguidos: a quién avisa, cada cuánto y la propia alarma.
 */
function findBeats(code: Uint32Array, beat: KnownDriver['beat']): { at: number; alarm: number; loadedAt: number }[] {
  const starts = findAll(code, [BEAT_PERIOD])
    .map((i) => ({ callback: code[i - 1], alarm: code[i + 1] }))
    .filter((s) => inArm7Ram(s.callback) && inArm7Ram(s.alarm));
  return findAll(code, beat.code).flatMap((at) =>
    starts.filter((s) => isBeatOf(code, at + beat.send, s.callback - at * 4)).map((s) => ({ at, alarm: s.alarm, loadedAt: s.callback - at * 4 })),
  );
}

/**
 * ¿Es ese aviso el que se llama cuando el juego corre? Si lo es, el programa se carga en `loadedAt`, y en la dirección a la
 * que el aviso llama (la palabra `send`) tiene que empezar una función.
 */
const isBeatOf = (code: Uint32Array, send: number, loadedAt: number) => code[(code[send] - loadedAt) / 4] >>> 16 === PUSH;

export function soundPacing(rom: Uint8Array, known = DRIVERS): SoundPacing | null {
  const program = arm7(rom);
  if (!program) return null;
  for (const driver of known) {
    const pacing = pacingOf(program, driver);
    if (pacing) return pacing;
  }
  return null;
}

function pacingOf({ at, code }: { at: number; code: Uint32Array }, known: KnownDriver): SoundPacing | null {
  const timer = findFunction(code, known.timer, timerVaries(known.timer));
  const square = findFunction(code, known.square, squareVaries(known.square));
  const beat = single(findBeats(code, known.beat));
  if (timer === null || square === null || beat === null) return null;
  // El ARM7 se carga por bloques. De unas funciones se salta a otras, así que tienen que estar en el mismo.
  if (![timer, square].every((i) => inArm7Ram(beat.loadedAt + i * 4))) return null;

  const pitchTable = callee(code, timer + known.timer.pitchTable);
  const decay = callee(code, square + known.square.decay);
  const toneCall = single(callsTo(code, timer));
  const squareCall = single(callsTo(code, square).filter((i) => matches(code, i - known.beforeSquare.length, known.beforeSquare)));
  if (pitchTable === null || decay === null || toneCall === null || squareCall === null) return null;
  const channelIn = CHANNEL_REGISTERS.find((r) => matches(code, toneCall + 1, afterTone(r, known.bits)));
  if (channelIn === undefined) return null;
  const channels = code[square + known.square.channels];
  if (code[square + known.square.pans] !== channels + 4 || code[square + known.square.volumes] !== channels + 0x14) return null;

  // Sin ellas, el resto del sonido se frena igual.
  const direct = known.direct ? findFunction(code, known.direct, directVaries) : null;
  const retune = known.retune ? findFunction(code, known.retune, []) : null;
  const put = (where: number, words: number[]): RomPatch => ({ offset: at + where * 4, bytes: bytesOf(words) });
  const moved = { code: known.beat.code[0], data: code[beat.at + known.beat.code.length] };
  return {
    patches: [
      put(timer, timerCode({ pitchTable: pitchTable * 4, beat: beat.at * 4, alarm: beat.alarm, moved, channelIn }, timer * 4)),
      put(beat.at, [branch(JUMP, beat.at * 4, (timer + BEAT_CODE) * 4)]),
      put(
        square,
        squareCode({ decay: decay * 4, channels, masterPan: code[square + known.square.masterPan], waves: beat.loadedAt + (timer + WAVES) * 4 }, square * 4),
      ),
      put(squareCall, [branch(CALL, squareCall * 4, (square + SQUARE_CODE) * 4)]),
      put(toneCall + AFTER_TONE_WORDS, [NOTHING]), // con 32 pasos por ciclo, esos dos bits ya se notarían
      ...(direct === null || retune === null ? [] : [put(direct, directCode()), put(retune, retuneCode())]),
    ],
    pace: (slowdown) => ({ region: 'main', address: PACE_ADDRESS, bytes: bytesOf([Math.round(slowdown * PACE_ONE)]) }),
  };
}

function bytesOf(words: number[]): Uint8Array {
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  words.forEach((w, i) => view.setUint32(i * 4, w, true));
  return bytes;
}
