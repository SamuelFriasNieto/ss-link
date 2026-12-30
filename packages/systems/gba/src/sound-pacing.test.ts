import { expect, test } from 'vitest';
import { PACE_ADDRESS, soundPacing } from './sound-pacing';
import { runArm } from './test/arm';

const ROM = 0x0800_0000;
const MIX = 0x400;
const BEAT = 0x800;
const [INFO_POINTER, IDENT] = [0x03007ff0, 0x68736d53];
const INFO = 0x03001000;
const STACK = 0x03007f00;
const TIMER = 0x04000100;
const CHIP = 0x0400008c;
/** Lo que mezcla Esmeralda en cada fotograma: 224 muestras a los dos lados, en un búfer de siete. */
const SAMPLES = 224;
const [BUFFER, SIDE] = [INFO + 0x350, 0x630];

/** El CRC-32 de siempre, bit a bit. */
const crc32 = (bytes: Uint8Array) =>
  ~bytes.reduce((crc, b) => Array.from({ length: 8 }).reduce((c: number) => (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0), crc ^ b), -1) >>> 0;

/** Una ROM con las dos funciones del programa de sonido tal como empiezan en los juegos, y el final sin usar. */
function fakeRom(): Uint8Array {
  const rom = new Uint8Array(0x2000);
  const view = new DataView(rom.buffer);
  for (let i = 0; i < 0x1000; i++) rom[i] = (i * 37) & 0xff;
  rom.fill(0xff, 0x1000);
  const put = (at: number, code: number[]) => code.forEach((op, i) => view.setUint16(at + i * 2, op, true));
  put(MIX, [0x481a, 0x6800, 0x4a1a, 0x6803, 0x429a, 0xd000, 0x4770, 0x3301, 0x6003, 0xb5f0]);
  [INFO_POINTER, IDENT, 0x030010c1, 0x04000006, 0x350, SIDE].forEach((w, i) => view.setUint32(MIX + 0x6c + i * 4, w, true));
  put(BEAT, [0x48aa, 0x6800, 0x4aaa, 0x6803, 0x1a9b, 0x2b01, 0xd818, 0x7901, 0x3901, 0x7101]);
  [INFO_POINTER, IDENT].forEach((w, i) => view.setUint32(BEAT + 0x2ac + i * 4, w, true));
  return rom;
}

/** La consola con esa ROM ya cambiada. `beat` y `mix` hacen lo que las funciones originales con los datos del sonido. */
function fakeConsole() {
  const rom = fakeRom();
  const pacing = soundPacing(rom)!;
  for (const p of pacing.patches) rom.set(p.bytes, p.offset);
  const ram = new Uint8Array(0x8000);
  const io = new Map<number, number>();
  const place = (address: number) => (address >= ROM ? { bytes: rom, at: address - ROM } : { bytes: ram, at: address - 0x03000000 });
  const load = (address: number, size: number) => {
    const { bytes, at } = place(address);
    return Array.from({ length: size }, (_, i) => bytes[at + i] * 2 ** (8 * i)).reduce((a, b) => a + b);
  };
  const store = (address: number, value: number, size: number) => {
    if (address >> 24 === 4) return void io.set(address, value & 0xffff);
    const { bytes, at } = place(address);
    for (let i = 0; i < size; i++) bytes[at + i] = value >>> (8 * i);
  };
  const byte = (offset: number) => load(INFO + offset, 1);
  store(INFO_POINTER, INFO, 4);
  store(INFO, IDENT, 4);
  store(INFO + 4, 7, 1);
  store(INFO + 0xb, 7, 1);
  store(INFO + 0x10, SAMPLES, 4);

  /** Los compases dados, las vueltas del búfer y los trozos mezclados, en orden. */
  const log: string[] = [];
  const r = new Uint32Array(16);
  const asLeft = () => expect([r[0], r[2], r[3]], 'los registros con los que sigue la función').toEqual([INFO, IDENT, load(INFO, 4)]);
  const calls = new Map([
    [
      ROM + BEAT + 9,
      () => {
        asLeft();
        if (load(INFO, 4) - IDENT > 1) return;
        const left = byte(4) - 1;
        store(INFO + 4, left > 0 ? left : byte(0xb), 1);
        log.push(left > 0 ? 'compás' : 'vuelta');
      },
    ],
    [
      ROM + MIX + 9,
      () => {
        asLeft();
        if (load(INFO, 4) !== IDENT) return;
        const left = byte(4) - 1;
        log.push(`mezcla ${left > 0 ? byte(0xb) - left : 0}`);
        r[1] = r[2] = r[3] = r[12] = 0xbad;
      },
    ],
  ]);
  /** Entra como el juego: por el principio de la función, donde está el salto. */
  const enter = (at: number) => {
    r.fill(0x5afe);
    r[13] = STACK;
    const saved = r.slice(4, 12);
    expect(load(ROM + at, 4), 'ldr r1, [pc]; bx r1').toBe(0x47084900);
    runArm({ r, load, store, calls }, load(ROM + at + 4, 4));
    expect([r[13], ...r.slice(4, 12)]).toEqual([STACK, ...saved]);
  };
  return {
    log,
    io,
    load,
    store,
    pace: (slowdown: number) => {
      const { address, bytes } = pacing.pace(slowdown);
      bytes.forEach((b, i) => store(address + i, b, 1));
    },
    /** Lo que pasa en cada fotograma, en pocas palabras. */
    frames: (count: number) =>
      Array.from({ length: count }, () => {
        log.length = 0;
        enter(BEAT);
        enter(MIX);
        return log.join(', ');
      }),
  };
}

test('sin escribir ningún ritmo, y a 1×, cada fotograma da su compás y su mezcla, y no toca el temporizador', () => {
  for (const pace of [null, 1]) {
    const c = fakeConsole();
    if (pace) c.pace(pace);
    expect(c.frames(8)).toEqual([
      'compás, mezcla 2',
      'compás, mezcla 3',
      'compás, mezcla 4',
      'compás, mezcla 5',
      'compás, mezcla 6',
      'compás, mezcla 0',
      'vuelta, mezcla 1',
      'compás, mezcla 2',
    ]);
    expect(c.io.get(TIMER)).toBeUndefined();
    expect(c.io.get(CHIP)).toBe(4);
  }
});

test('a 3× da un compás de cada tres fotogramas, y las muestras y el chip van tres veces más lentos', () => {
  const c = fakeConsole();
  c.pace(3);
  expect(c.frames(7)).toEqual(['vuelta, mezcla 1', '', '', 'compás, mezcla 2', '', '', 'compás, mezcla 3']);
  expect(c.io.get(TIMER)).toBe(0x10000 - 1254 * 3);
  expect(c.io.get(CHIP)).toBe(12);
  const next = c.frames(21).filter(Boolean);
  expect(next).toEqual([
    'compás, mezcla 4',
    'compás, mezcla 5',
    'compás, mezcla 6',
    'compás, mezcla 0',
    'vuelta, mezcla 1',
    'compás, mezcla 2',
    'compás, mezcla 3',
  ]);
});

test('con un ritmo de medio en medio, la vuelta tiene compases pares y acaba justo con un fotograma', () => {
  const c = fakeConsole();
  c.pace(2.5);
  const all = c.frames(31);
  expect(all.flatMap((what, i) => (what.startsWith('vuelta') ? [i] : []))).toEqual([0, 15, 30]);
  expect(all.slice(0, 15).filter(Boolean)).toHaveLength(6);
  expect(c.io.get(TIMER)).toBe(0x10000 - 1254 * 2.5);
  expect(c.io.get(CHIP)).toBe(10);
});

test('a medio ritmo mezcla dos trozos por fotograma, seguidos', () => {
  const c = fakeConsole();
  c.pace(0.5);
  expect(c.frames(4)).toEqual(['vuelta, mezcla 1, mezcla 2', 'compás, mezcla 3, mezcla 4', 'compás, mezcla 5, mezcla 0', 'vuelta, mezcla 1, mezcla 2']);
  expect(c.io.get(TIMER)).toBe(0x10000 - 1254 / 2);
  expect(c.io.get(CHIP)).toBe(2);
});

test('al cambiar de ritmo sigue por lo que iba a sonar, y al volver a 1× todo queda como estaba', () => {
  const c = fakeConsole();
  c.frames(3); // quedan 4 compases: suena el tercer trozo, y el siguiente es el 4
  for (const side of [0, SIDE]) for (let i = 0; i < SAMPLES; i++) c.store(BUFFER + side + 4 * SAMPLES + i, side ? 200 : 100 + (i % 7), 1);
  c.pace(1.5);
  expect(c.frames(1)).toEqual(['vuelta, mezcla 1']);
  expect([0, 1, SAMPLES - 1].map((i) => c.load(BUFFER + i, 1))).toEqual([100, 101, 100 + ((SAMPLES - 1) % 7)]);
  expect([0, SAMPLES - 1].map((i) => c.load(BUFFER + SIDE + i, 1))).toEqual([200, 200]);
  expect(c.load(INFO + 0xb, 1)).toBe(6);
  c.frames(2);
  c.pace(1);
  expect(c.frames(2)).toEqual(['vuelta, mezcla 1', 'compás, mezcla 2']);
  expect(c.load(INFO + 0xb, 1)).toBe(7);
  expect(c.io.get(TIMER)).toBe(0x10000 - 1254);
});

test('si el juego enciende el sonido de nuevo, se vuelve a poner el temporizador; con él parado, no toca nada', () => {
  const c = fakeConsole();
  c.pace(4);
  c.frames(3);
  c.store(INFO, IDENT + 10, 4);
  c.io.clear();
  expect(c.frames(2)).toEqual(['', '']);
  expect(c.io.size).toBe(0);
  c.store(INFO, IDENT, 4);
  c.store(INFO + 4, 0, 1);
  expect(c.frames(1)).toEqual(['vuelta, mezcla 1']);
  expect(c.io.get(TIMER)).toBe(0x10000 - 1254 * 4);
});

test('el CRC de la ROM no cambia: mGBA reconoce por él los juegos', () => {
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  const rom = fakeRom();
  const before = crc32(rom);
  const { patches } = soundPacing(rom)!;
  expect(crc32(rom), 'no toca la ROM que recibe').toBe(before);
  for (const p of patches) rom.set(p.bytes, p.offset);
  expect(crc32(rom)).toBe(before);
});

test('el ritmo se escribe en medios', () => {
  expect(soundPacing(fakeRom())!.pace(2.5)).toEqual({ region: 'main', address: PACE_ADDRESS, bytes: Uint8Array.of(5) });
});

test('si algo no cuadra, no cambia nada', () => {
  const broken = (change: (rom: Uint8Array) => void) => {
    const rom = fakeRom();
    change(rom);
    return soundPacing(rom);
  };
  expect(broken(() => {})).not.toBeNull();
  expect(
    broken((rom) => (rom[MIX + 8] ^= 1)),
    'otra mezcla',
  ).toBeNull();
  expect(
    broken((rom) => (rom[BEAT + 8] ^= 1)),
    'otro compás',
  ).toBeNull();
  expect(
    broken((rom) => (rom[MIX + 0x6c] ^= 4)),
    'el puntero en otro sitio',
  ).toBeNull();
  expect(
    broken((rom) => (rom[MIX + 0x6c + 16] ^= 4)),
    'el búfer en otro sitio',
  ).toBeNull();
  expect(
    broken((rom) => rom.copyWithin(0xc00, BEAT, BEAT + 0x14)),
    'dos que se parecen, pero una no carga sus constantes',
  ).not.toBeNull();
  expect(
    broken((rom) => rom.copyWithin(0x1400, MIX, MIX + 0x100)),
    'dos mezclas',
  ).toBeNull();
  expect(
    broken((rom) => (rom[rom.length - 20] = 1)),
    'el final, ocupado',
  ).toBeNull();
  expect(soundPacing(new Uint8Array(0x100))).toBeNull();
  expect(soundPacing(new Uint8Array(0))).toBeNull();
});
