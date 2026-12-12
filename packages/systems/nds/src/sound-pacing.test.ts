import { describe, expect, test } from 'vitest';
import { fingerprint, soundPacing, type KnownTimer } from './sound-pacing';
import { runArm, type Cpu } from './test/arm';

// Una ROM sintética con un programa de sonido de mentira: la forma es la del real, los bytes no.
const ARM7_AT = 0x400;
const LOADED_AT = 0x037f8000;
const TIMER_AT = 0x100;
const PITCH_TABLE_AT = 0x300;
const BEAT_AT = 0x340;
const START_AT = 0x380;
const SEND_AT = 0x3c0;
const SEND = LOADED_AT + SEND_AT;
const QUEUE = 0x03806ef4;
const ALARM = 0x03806f14;

const branch = (op: number, from: number, to: number) => (op | (((to - from - 8) >> 2) & 0xffffff)) >>> 0;
const timerWords = Array.from({ length: 71 }, (_, i) => (0xe0800000 + i * 0x1003) >>> 0);
timerWords[14] = branch(0xeb000000, TIMER_AT + 14 * 4, PITCH_TABLE_AT);
const known: KnownTimer = { head: timerWords.slice(0, 4), words: 71, pitchTableCall: 14, hash: fingerprint(timerWords, 14) };
const beatWords = [0xe59fc00c, 0xe59f000c, 0xe3a01001, 0xe3a02000, 0xe12fff1c, SEND, QUEUE];
const startWords = [LOADED_AT + BEAT_AT, 0xaa8, ALARM];

function romWith(blocks: [number, number[]][]): Uint8Array {
  const rom = new Uint8Array(0x1000);
  const view = new DataView(rom.buffer);
  view.setUint32(0x30, ARM7_AT, true);
  view.setUint32(0x3c, 0x600, true);
  for (const [at, words] of blocks) words.forEach((w, i) => view.setUint32(ARM7_AT + at + i * 4, w, true));
  return rom;
}
const DRIVER: [number, number[]][] = [
  [TIMER_AT, timerWords],
  [BEAT_AT, beatWords],
  [START_AT, startWords],
  [SEND_AT, [0xe92d41f0]], // push {…}: empieza una función
];

/** El programa ya parcheado, cargado donde lo pone el juego, con el ritmo `factor` escrito (o sin escribir). */
function patched(factor: number | null) {
  const rom = romWith(DRIVER);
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
    load: (a) => (a >>> 24 === 2 ? (ram.get(a & 0x3fffff) ?? 0) : a >= LOADED_AT && a < LOADED_AT + 0x600 ? code.getUint32(a - LOADED_AT, true) : (ram.get(a) ?? 0)),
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

function calcTimer(timer: number, pitch: number, factor: number | null): number {
  const { cpu } = patched(factor);
  cpu.calls.set(LOADED_AT + PITCH_TABLE_AT, (r) => (r[0] = pitchTable(r[0])));
  cpu.r[0] = timer;
  cpu.r[1] = pitch >>> 0;
  cpu.r[4] = 0x44;
  cpu.r[5] = 0x55;
  runArm(cpu, LOADED_AT + TIMER_AT);
  expect([cpu.r[4], cpu.r[5], cpu.r[13]]).toEqual([0x44, 0x55, 0x0380ff00]); // deja los registros como estaban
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
    for (const t of TIMERS) for (const p of PITCHES) expect(calcTimer(t, p, factor), `${t} ${p}`).toBe(expected(t, p, factor));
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
  test('los cambios caen dentro de las dos funciones y no pisan nada más', () => {
    const before = romWith(DRIVER);
    const after = romWith(DRIVER);
    for (const p of soundPacing(before, known)!.patches) after.set(p.bytes, p.offset);
    const changed = [...after.keys()].filter((i) => after[i] !== before[i]).map((i) => i - ARM7_AT);
    expect(changed.length).toBeGreaterThan(0);
    for (const i of changed) expect((i >= TIMER_AT && i < TIMER_AT + 71 * 4) || (i >= BEAT_AT && i < BEAT_AT + 4), i.toString(16)).toBe(true);
  });

  test('no cambia la ROM que se le pasa', () => {
    const rom = romWith(DRIVER);
    soundPacing(rom, known);
    expect(rom).toEqual(romWith(DRIVER));
  });

  const other = (i: number) => timerWords.map((w, k) => (k === i ? (w ^ 1) >>> 0 : w));
  test.each<[string, [number, number[]][]]>([
    ['sin el programa de sonido', []],
    ['sin la función del tono', DRIVER.slice(1)],
    ['sin la función del compás', [DRIVER[0], DRIVER[2], DRIVER[3]]],
    ['sin dónde se pone la alarma', [DRIVER[0], DRIVER[1], DRIVER[3]]],
    ['con un compás que llama a algo que no es una función', DRIVER.slice(0, 3)],
    ['con la función del tono cambiada por dentro', [...DRIVER, [TIMER_AT, other(40)]]],
    // El ARM7 se carga por bloques: aquí, el aviso dice que el programa empieza tan arriba que el tono caería fuera.
    ['con las dos funciones en bloques distintos', [DRIVER[0], [BEAT_AT, [...beatWords.slice(0, 5), LOADED_AT - BEAT_AT + SEND_AT, QUEUE]], [START_AT, [LOADED_AT, 0xaa8, ALARM]], DRIVER[3]]],
    ['con la función del tono repetida', [...DRIVER, [0x400, timerWords]]],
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
