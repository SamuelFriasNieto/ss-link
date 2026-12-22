import { describe, expect, test } from 'vitest';
import { fingerprint, soundPacing, type KnownDriver } from './sound-pacing';
import { runArm, type Cpu } from './test/arm';

// Una ROM sintética con un programa de sonido de mentira: la forma es la del real, los bytes no.
const ARM7_AT = 0x400;
const PROGRAM_SIZE = 0x800;
const LOADED_AT = 0x037f8000;
const TIMER_AT = 0x100;
const PITCH_TABLE_AT = 0x300;
const BEAT_AT = 0x340;
const START_AT = 0x380;
const SEND_AT = 0x3c0;
const SEND = LOADED_AT + SEND_AT;
const QUEUE = 0x03806ef4;
const ALARM = 0x03806f14;
const TONE_CALL_AT = 0x3d0;
const PSG_AT = 0x400;
const DECAY_AT = 0x4c0;
const PSG_CALL_AT = 0x4e0;
const MASTER_PAN = 0x03806aec;
/** Los datos de los canales: la atenuación, y por canal el paneo y el volumen que pidió el juego. */
const CHANNELS = 0x03806eac;

const branch = (op: number, from: number, to: number) => (op | (((to - from - 8) >> 2) & 0xffffff)) >>> 0;
const call = (from: number, to: number) => branch(0xeb000000, from, to);
const timerWords = Array.from({ length: 71 }, (_, i) => (0xe0800000 + i * 0x1003) >>> 0);
timerWords[14] = call(TIMER_AT + 14 * 4, PITCH_TABLE_AT);
const psgWords = Array.from({ length: 43 }, (_, i) => (0xe0400000 + i * 0x2005) >>> 0);
psgWords[23] = call(PSG_AT + 23 * 4, DECAY_AT);
psgWords.splice(38, 5, MASTER_PAN, CHANNELS, CHANNELS + 0x14, CHANNELS + 4, 0xfff5);
const known: KnownDriver = {
  timer: { head: timerWords.slice(0, 4), words: 71, varies: [14], hash: fingerprint(timerWords, [14]) },
  square: { head: psgWords.slice(0, 4), words: 43, varies: [23, 38, 39, 40, 41], hash: fingerprint(psgWords, [23, 38, 39, 40, 41]) },
};
const beatWords = [0xe59fc00c, 0xe59f000c, 0xe3a01001, 0xe3a02000, 0xe12fff1c, SEND, QUEUE];
const startWords = [LOADED_AT + BEAT_AT, 0xaa8, ALARM];
/** En qué registro lleva el canal quien pide su tono: r5 en HeartGold y SoulSilver, r4 en Platino. */
type ChannelRegister = 4 | 5;
const LOAD_TYPE = { 4: 0xe5d41001, 5: 0xe5d51001 }; // ldrb r1, [r4 o r5, #1]
/** Quien pide el tono de un canal y le quita los dos últimos bits si es de onda cuadrada. */
const toneCallWords = (channelIn: ChannelRegister) => [call(TONE_CALL_AT, TIMER_AT), LOAD_TYPE[channelIn], 0xe3510001, 0x059f10d8, 0x00000001];
/** Quien pone a sonar un canal de onda cuadrada, y quien lo hace porque el juego lo pide a mano. */
const psgCallWords = [0xe58d1004, 0xe5981044, 0xe1a03443, call(PSG_CALL_AT + 12, PSG_AT), 0, call(PSG_CALL_AT + 20, PSG_AT)];

function romWith(blocks: [number, number[]][]): Uint8Array {
  const rom = new Uint8Array(0x2000);
  const view = new DataView(rom.buffer);
  view.setUint32(0x30, ARM7_AT, true);
  view.setUint32(0x3c, PROGRAM_SIZE, true);
  for (const [at, words] of blocks) words.forEach((w, i) => view.setUint32(ARM7_AT + at + i * 4, w, true));
  return rom;
}
const DRIVER: [number, number[]][] = [
  [TIMER_AT, timerWords],
  [BEAT_AT, beatWords],
  [START_AT, startWords],
  [SEND_AT, [0xe92d41f0]], // push {…}: empieza una función
  [TONE_CALL_AT, toneCallWords(5)],
  [PSG_AT, psgWords],
  [PSG_CALL_AT, psgCallWords],
];
const driverWith = (channelIn: ChannelRegister): [number, number[]][] => [...DRIVER, [TONE_CALL_AT, toneCallWords(channelIn)]];
/** El programa sin alguna de sus partes. */
const without = (...at: number[]) => DRIVER.filter(([a]) => !at.includes(a));

/** El programa ya parcheado, cargado donde lo pone el juego, con el ritmo `factor` escrito (o sin escribir). */
function patched(factor: number | null, channelIn: ChannelRegister = 5) {
  const rom = romWith(driverWith(channelIn));
  const pacing = soundPacing(rom, known)!;
  for (const p of pacing.patches) rom.set(p.bytes, p.offset);
  const code = new DataView(rom.buffer, ARM7_AT);
  const ram = new Map<number, number>();
  if (factor !== null) {
    const w = pacing.pace(factor);
    ram.set(w.address & 0x3fffff, new DataView(w.bytes.buffer, w.bytes.byteOffset).getUint32(0, true));
  }
  const cpu: Cpu = {
    r: new Uint32Array(16),
    load: (a) => (a >>> 24 === 2 ? (ram.get(a & 0x3fffff) ?? 0) : a >= LOADED_AT && a < LOADED_AT + PROGRAM_SIZE ? code.getUint32(a - LOADED_AT, true) : (ram.get(a) ?? 0)),
    store: (a, v) => void ram.set(a, v),
    calls: new Map(),
  };
  cpu.r[13] = 0x0380ff00;
  return { cpu, ram };
}

const pitchTable = (p: number) => Math.round(0x10000 * 2 ** (p / 768)) - 0x10000;

/** Lo que calcula la función original (pret/pokediamond, SND_CalcTimer), con el ritmo aplicado al final. */
function expected(timer: number, pitch: number, factor = 1): number {
  const octave = Math.floor(-pitch / 768);
  const p = -pitch - octave * 768;
  const exact = (BigInt(pitchTable(p) + 0x10000) * BigInt(timer) * BigInt(Math.round(factor * 256))) << 40n;
  const value = Number((exact >> BigInt(64 - Math.max(-40, Math.min(40, octave)))) );
  return Math.min(0xffff, Math.max(0x10, value));
}

const PCM = 0;
const SQUARE = 1;
const NOISE = 2;

function calcTimer(timer: number, pitch: number, factor: number | null, type = PCM, channelIn: ChannelRegister = 5): number {
  const { cpu, ram } = patched(factor, channelIn);
  const channel = 0x03807000;
  ram.set(channel, type << 8);
  cpu.calls.set(LOADED_AT + PITCH_TABLE_AT, (r) => (r[0] = pitchTable(r[0])));
  cpu.r[0] = timer;
  cpu.r[1] = pitch >>> 0;
  cpu.r[4] = 0x44;
  cpu.r[5] = 0x55;
  cpu.r[channelIn] = channel; // el canal está ahí cuando se pide su tono
  const mine = [cpu.r[4], cpu.r[5], 0x0380ff00];
  runArm(cpu, LOADED_AT + TIMER_AT);
  expect([cpu.r[4], cpu.r[5], cpu.r[13]]).toEqual(mine); // deja los registros como estaban
  return cpu.r[0];
}

const TIMERS = [0, 1, 16, 379, 512, 1024, 2048, 8006, 30000, 0xffff];
const PITCHES = [0, 1, -1, 64, -64, 767, 768, 769, -767, -768, -769, 1536, -1536, 5000, -5000, 9000, -9000, 30000, -30000];

describe('soundPacing: el tono de cada nota', () => {
  test('sin ritmo escrito, o a 1×, da lo mismo que el programa original', () => {
    for (const t of TIMERS) {
      for (const p of PITCHES) {
        expect(calcTimer(t, p, null), `${t} ${p}`).toBe(expected(t, p));
        expect(calcTimer(t, p, 1), `${t} ${p}`).toBe(expected(t, p));
      }
    }
  });

  test.each([[0.5], [1.5], [2.5], [4], [5]])('a %s×, cada nota dura eso de más', (factor) => {
    for (const t of TIMERS) for (const p of PITCHES) expect(calcTimer(t, p, factor, NOISE), `${t} ${p}`).toBe(expected(t, p, factor));
  });

  test.each([[0.5], [1], [2.5], [4], [5]])('a %s×, el de una onda cuadrada es la cuarta parte: cada ciclo se dibuja con cuatro veces más pasos', (factor) => {
    for (const t of TIMERS) for (const p of PITCHES) expect(calcTimer(t, p, factor, SQUARE), `${t} ${p}`).toBe(expected(t, p, factor / 4));
  });
});

describe('soundPacing: el canal en otro registro (Platino, #182)', () => {
  test.each([[PCM, 1], [NOISE, 1], [SQUARE, 1 / 4]])('un canal de tipo %i, a su ritmo', (type, part) => {
    for (const factor of [1, 2.5, 4]) for (const t of TIMERS) for (const p of PITCHES) expect(calcTimer(t, p, factor, type, 4), `${t} ${p}`).toBe(expected(t, p, factor * part));
  });

  test('en cualquier otro registro, no hace nada', () => {
    expect(soundPacing(romWith([...DRIVER, [TONE_CALL_AT + 4, [0xe5d61001]]]), known)).toBeNull();
  });
});

describe('soundPacing: las ondas cuadradas', () => {
  const CLOCK = 16756991;
  /** Pone a sonar el canal 9 y devuelve lo que se ha escrito en el chip de sonido. */
  function setup({ duty = 3, timer = 1000, volume = 100, divisor = 2, pan = 64, masterPan = -1, decay = 0, direct = false } = {}) {
    const { cpu, ram } = patched(4);
    const stack = 0x0380fe00;
    ram.set(stack, timer);
    ram.set(stack + 4, pan);
    ram.set(MASTER_PAN, masterPan >>> 0);
    ram.set(CHANNELS, decay);
    cpu.calls.set(LOADED_AT + DECAY_AT, (r) => (r[0] = r[0] * 10 + (r[1] & 1))); // reconocible
    const mine = [0x44, 0x55, 0x66, 0x77];
    mine.forEach((v, i) => (cpu.r[4 + i] = v));
    cpu.r[13] = stack;
    [9, duty, volume, divisor].forEach((v, i) => (cpu.r[i] = v));
    // Se entra por donde entra el juego: la llamada que hay ahora en cada sitio.
    const at = PSG_CALL_AT + (direct ? 20 : 12);
    const w = cpu.load(LOADED_AT + at);
    runArm(cpu, LOADED_AT + at + 8 + ((w << 8) >> 6));
    expect([...cpu.r.slice(4, 8), cpu.r[13]]).toEqual([...mine, stack]);
    const chip = (o: number) => (ram.get(0x04000490 + o) ?? 0) >>> 0;
    const source = chip(4);
    const bytes = Array.from({ length: 32 }, (_, i) => ((cpu.load(((source + i) & ~3) >>> 0) >>> (((source + i) & 3) * 8)) << 24) >> 24);
    return { control: chip(0), timer: chip(8) & 0xffff, loopStart: chip(8) >>> 16, loopWords: chip(12), bytes, asked: [ram.get(CHANNELS + 12)! >>> 8 & 0xff, ram.get(CHANNELS + 0x1c)! >>> 8 & 0xff] };
  }

  test.each([0, 1, 2, 3, 4, 5, 6])('la de ciclo %i se dibuja entera: la parte baja y después la alta, como la hace el chip', (duty) => {
    const high = (duty + 1) * 4;
    expect(setup({ duty }).bytes).toEqual([...Array(32 - high).fill(-127), ...Array(high).fill(127)]);
  });

  test('suena en bucle, como muestra de 8 bits, con su volumen, su paneo y su temporizador', () => {
    const { control, timer, loopStart, loopWords } = setup({ timer: 1000, volume: 100, divisor: 2, pan: 37 });
    expect(control.toString(16)).toBe(((1 << 27) | (37 << 16) | (2 << 8) | 100).toString(16));
    expect(timer).toBe(0x10000 - 1000);
    expect([loopStart, loopWords]).toEqual([0, 8]);
  });

  test('respeta el paneo general y la atenuación del sonido envolvente, y apunta lo que pidió el juego', () => {
    expect((setup({ pan: 10, masterPan: 90 }).control >>> 16) & 0x7f).toBe(90);
    expect(setup({ pan: 10, masterPan: 90 }).asked[0]).toBe(10);
    expect(setup({ volume: 5, pan: 11, decay: 1 }).control & 0x7f).toBe(51);
    expect(setup({ volume: 5, pan: 11, decay: 1 }).asked[1]).toBe(5);
  });

  test('si el juego la pone a mano, con su temporizador de 8 pasos, suena igual de aguda', () => {
    expect(setup({ timer: 4000, direct: true }).timer).toBe(0x10000 - 1000);
  });

  // El choque contra una pared de HeartGold y SoulSilver: con 8 pasos, su temporizador no cabe en 16 bits desde 2,5×.
  test.each([[1], [2], [3], [4], [5]])('a %s×, un golpe grave de 80 Hz sigue siendo de 80 Hz', (factor) => {
    const timer = calcTimer(26183, 0, factor, SQUARE);
    expect((CLOCK / (timer * 32)) * factor).toBeCloseTo(80, 0);
  });

  test('no se le quitan bits al temporizador: con 32 pasos se notaría en los agudos', () => {
    const { cpu } = patched(1);
    expect(cpu.load(LOADED_AT + TONE_CALL_AT + 16)).toBe(0xe1a00000); // no hace nada
  });
});

describe('soundPacing: el compás', () => {
  const beat = (factor: number | null) => {
    const { cpu, ram } = patched(factor);
    let sent: number[] = [];
    cpu.calls.set(SEND, (r) => (sent = [r[0], r[1], r[2]]));
    runArm(cpu, LOADED_AT + BEAT_AT);
    return { period: ram.get(ALARM + 0x1c), sent };
  };

  test.each([
    [null, 0xaa8],
    [1, 0xaa8],
    [4, 0xaa8 * 4],
    [2.5, 0xaa8 * 2.5],
    [0.5, 0xaa8 / 2],
  ])('con ritmo %s, la alarma se repite cada %s', (factor, period) => {
    expect(beat(factor).period).toBe(period);
  });

  test('y sigue avisando al programa de sonido, como antes', () => {
    expect(beat(3).sent).toEqual([QUEUE, 1, 0]);
  });
});

describe('soundPacing: solo toca lo que reconoce', () => {
  test('los cambios caen dentro de las funciones reconocidas y no pisan nada más', () => {
    const before = romWith(DRIVER);
    const after = romWith(DRIVER);
    for (const p of soundPacing(before, known)!.patches) after.set(p.bytes, p.offset);
    const changed = [...after.keys()].filter((i) => after[i] !== before[i]).map((i) => i - ARM7_AT);
    expect(changed.length).toBeGreaterThan(0);
    const places = [
      [TIMER_AT, 71],
      [BEAT_AT, 1],
      [TONE_CALL_AT + 16, 1],
      [PSG_AT, 43],
      [PSG_CALL_AT + 12, 1],
    ];
    for (const i of changed) expect(places.some(([at, words]) => i >= at && i < at + words * 4), i.toString(16)).toBe(true);
  });

  test('no cambia la ROM que se le pasa', () => {
    const rom = romWith(DRIVER);
    soundPacing(rom, known);
    expect(rom).toEqual(romWith(DRIVER));
  });

  const other = (i: number) => timerWords.map((w, k) => (k === i ? (w ^ 1) >>> 0 : w));
  test.each<[string, [number, number[]][]]>([
    ['sin el programa de sonido', []],
    ['sin la función del tono', without(TIMER_AT)],
    ['sin la función del compás', without(BEAT_AT)],
    ['sin dónde se pone la alarma', without(START_AT)],
    ['con un compás que llama a algo que no es una función', without(SEND_AT)],
    ['sin nadie que pida el tono', without(TONE_CALL_AT)],
    ['con quien pide el tono haciendo otra cosa después', [...DRIVER, [TONE_CALL_AT + 4, [0xe5d51002]]]],
    ['sin la función de las ondas cuadradas', without(PSG_AT)],
    ['sin nadie que las ponga a sonar', without(PSG_CALL_AT)],
    ['con los datos de los canales en otro orden', [...DRIVER, [PSG_AT + 40 * 4, [CHANNELS + 0x18]]]],
    ['con la función del tono cambiada por dentro', [...DRIVER, [TIMER_AT, other(40)]]],
    // El ARM7 se carga por bloques: aquí, el aviso dice que el programa empieza tan arriba que el tono caería fuera.
    ['con las dos funciones en bloques distintos', [...DRIVER, [BEAT_AT, [...beatWords.slice(0, 5), LOADED_AT - BEAT_AT + SEND_AT, QUEUE]], [START_AT, [LOADED_AT, 0xaa8, ALARM]]]],
    ['con la función del tono repetida', [...DRIVER, [0x600, timerWords]]],
    ['con dos compases posibles', [...DRIVER, [0x540, beatWords], [0x580, [LOADED_AT + 0x540, 0xaa8, ALARM]]]],
    ['con una alarma fuera de la memoria del sonido', [...DRIVER, [START_AT, [LOADED_AT + BEAT_AT, 0xaa8, 0x1234]]]],
  ])('%s, no hace nada', (_name, blocks) => {
    expect(soundPacing(romWith(blocks), known)).toBeNull();
  });

  test('una cabecera que apunta fuera de la ROM tampoco', () => {
    const rom = romWith(DRIVER);
    new DataView(rom.buffer).setUint32(0x3c, 0x7fffffff, true);
    expect(soundPacing(rom, known)).toBeNull();
    expect(soundPacing(new Uint8Array(16), known)).toBeNull();
  });
});
