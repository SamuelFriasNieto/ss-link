// La GBA con el núcleo de verdad (ADR 0074 y 0080): su memoria, el código que se cambia en marcha, volver atrás, los estados
// y la hora. Archivo aparte: cada uno corre en su proceso, y el núcleo solo carga una ROM (ADR 0005).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MGBA } from './core-profiles';
import { openEmulator } from './cores';
import type { LibretroEmulator } from './emulator';
import { seal } from './state-seal';

const CORES = join(__dirname, '..', '..', '..', '..', 'cores');
const MAIN = { name: 'main', base: 0x0200_0000, size: 0x0800_0000 };
const [EWRAM, IWRAM, ROM] = [0x0200_0000, 0x0300_0000, 0x0800_0000];
/** Donde la ROM de prueba tiene el `mov r3, #1` de su bucle. */
const LOOP = ROM + 0x120;
/** Donde deja lo último que ha leído del reloj del cartucho: un byte por cada bit. */
const CLOCK = EWRAM + 0x10;
const CLOCK_BITS = 7 * 8;

const words = (...list: number[]) => new Uint8Array(Uint32Array.from(list).buffer);
/** mov r3, #value */
const mov = (value: number) => words(0xe3a03000 | value);

/**
 * Copia una función a la RAM y da vueltas: cada vez, la ROM deja un 1 en EWRAM, y la función, otro en la palabra de al
 * lado. Después lee el reloj del cartucho, como los juegos. mGBA solo lo pone en los que sabe que lo llevan: por eso dice
 * ser Esmeralda.
 */
function loopRom(): Uint8Array {
  const rom = new Uint8Array(0x400);
  rom.set(words(0xea00003e)); // b 0x08000100, tras la cabecera y los registros del reloj
  rom.set(Buffer.from('BPEE'), 0xac);
  rom[0xb2] = 0x96;
  rom.set(
    words(
      0xe3a00402, // mov r0, #0x02000000
      0xe3a01403, // mov r1, #0x03000000
      0xe59f2024,
      0xe5812000, // la función, palabra a palabra: ldr r2, […]; str r2, [r1, …]
      0xe59f2020,
      0xe5812004,
      0xe59f201c,
      0xe5812008,
      0xe3a03001, // 120: mov r3, #1
      0xe5803000, //      str r3, [r0]
      0xe1a0e00f, //      mov lr, pc
      0xe1a0f001, //      mov pc, r1
      0xea000002, //      b 140
      0xe3a03001,
      0xe5803004,
      0xe1a0f00e, // la función: mov r3, #1; str r3, [r0, #4]; mov pc, lr
      0xe3a04408,
      0xe28440c4, // 140: r4 = 0x080000C4, las patillas del cartucho: 1, el pulso; 2, el dato; 4, la selección
      0xe3a05001,
      0xe1c450b4, // se pueden leer
      0xe3a05007,
      0xe1c450b2, // las tres, de salida
      0xe3a05001,
      0xe1c450b0, // sin seleccionar
      0xe3a05005,
      0xe1c450b0, // seleccionado
      0xe3a060a6,
      0xe3a07008, // la orden de leer fecha y hora, 0xA6: ocho bits, el menor primero
      0xe2065001,
      0xe1a05085,
      0xe3855004,
      0xe1c450b0, // 170: el bit, con el pulso bajo
      0xe3855001,
      0xe1c450b0, //                           y con el pulso alto
      0xe1a060a6,
      0xe2577001,
      0x1afffff6, //               el siguiente; bne 170
      0xe3a05005,
      0xe1c450b2, // el dato pasa a ser de entrada
      0xe2808010,
      0xe3a07038, // r8 = CLOCK; 56 bits
      0xe3a05004,
      0xe1c450b0,
      0xe3a05005,
      0xe1c450b0, // 1A4: un pulso
      0xe1d450b0,
      0xe1a050a5,
      0xe2055001,
      0xe4c85001, //      strb del bit, [r8], #1
      0xe2577001,
      0x1afffff5, //                              bne 1A4
      0xeaffffd3, // b 120
    ),
    0x100,
  );
  return rom;
}

describe.skipIf(!existsSync(join(CORES, MGBA.file)))('la GBA con el núcleo real', () => {
  let dir = '';
  let emu: LibretroEmulator;
  let early: unknown;
  const run = (frames = 1) => {
    for (let i = 0; i < frames; i++) emu.runFrame(false);
  };
  const marks = () => {
    const view = emu.read('main', { address: EWRAM, length: 8 })!;
    return [view.u32(EWRAM), view.u32(EWRAM + 4)];
  };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sslink-gba-'));
    emu = openEmulator({ id: 'gba', memoryMap: [MAIN] }, CORES, { system: dir, save: dir }, { resolution: 3 });
    emu.load(loopRom(), 'bucle.gba');
    early = emu.read('main', { address: EWRAM, length: 4 });
    run(3);
  });

  afterAll(() => {
    emu?.unload();
    rmSync(dir, { recursive: true, force: true });
  });

  test('se leen las dos zonas de RAM y la ROM, y lo que hay entre medias no', () => {
    expect(early).toBeNull(); // mGBA no monta la consola hasta el primer fotograma
    expect(emu.zones()).toEqual([
      { address: EWRAM, length: 0x4_0000 },
      { address: IWRAM, length: 0x8000 },
      { address: ROM, length: 0x400 },
    ]);
    expect(marks()).toEqual([1, 1]);
    expect(emu.read('main', { address: LOOP, length: 4 })!.u32(LOOP)).toBe(0xe3a03001);
    expect(emu.read('main', { address: EWRAM + 0x3_fffe, length: 4 })).toBeNull();
    expect(emu.read('main', { address: 0x0400_0000, length: 4 })).toBeNull(); // los registros de la consola
    expect(emu.read('main')).toBeNull();
  });

  test('por mucha resolución que se pida, dibuja a la de la consola', () => {
    expect(emu.resolution).toBe(1);
    expect(emu.canUpscale).toBe(false);
  });

  test('el código cambiado en la ROM y en la RAM se ejecuta, y volver atrás deshace los dos', () => {
    const moment = emu.checkpoint()!;
    expect(
      emu.writeCode('main', [
        { address: LOOP, bytes: mov(2) },
        { address: IWRAM, bytes: mov(3) },
      ]),
    ).toBe(true);
    run();
    expect(marks()).toEqual([2, 3]);
    expect(moment.back()).toBe(true);
    run();
    expect(marks()).toEqual([1, 1]);
  });

  test('volver atrás deshace también lo que el juego haya guardado en el cartucho', () => {
    const before = emu.saveRam()!;
    const same = () => Buffer.from(before).equals(emu.saveRam()!); // con `toEqual`, enseñar 128 KB distintos tarda minutos
    const moment = emu.checkpoint()!;
    expect(emu.writeSaveRam(before.map((b) => b ^ 0x5a))).toBe(true);
    expect(same()).toBe(false);
    expect(moment.back()).toBe(true);
    expect(same()).toBe(true);
  });

  test('los 16 bytes del reloj que otro emulador añade a la partida entran y salen igual', () => {
    const before = emu.saveRam()!;
    const given = new Uint8Array(before.length + 16).map((_, i) => i * 7);
    expect(emu.writeSaveRam(given)).toBe(true);
    run(3);
    expect(Buffer.from(emu.saveRam()!).equals(given)).toBe(true);
    expect(emu.writeSaveRam(before)).toBe(true);
    expect(emu.saveRam()!.length).toBe(before.length);
  });

  test('cargar un estado devuelve también la partida del cartucho, y no toca lo que otro emulador llevara detrás', () => {
    const cartridge = (value: number) => new Uint8Array(0x2_0000).fill(value);
    const extra = Uint8Array.from({ length: 16 }, (_, i) => i + 1);
    const is = (...parts: Uint8Array[]) => Buffer.concat(parts).equals(emu.saveRam()!);
    emu.writeSaveRam(cartridge(1));
    const state = emu.saveState()!;
    emu.writeSaveRam(Buffer.concat([cartridge(2), extra]));
    run(3);
    expect(emu.loadState(state)).toBe(true);
    expect(is(cartridge(1), extra)).toBe(true);
    run(3);
    expect(is(cartridge(1), extra)).toBe(true);
    emu.writeSaveRam(cartridge(0xff));
  });

  test.each([
    ['con un trozo cambiado', (state: Uint8Array) => state.fill(0x55, 1000, 1100)],
    ['con la segunda mitad a ceros', (state: Uint8Array) => state.fill(0, state.length >> 1)],
    ['cortado', (state: Uint8Array) => state.subarray(0, state.length - 1000)],
    ['sin la partida', () => seal(new Uint8Array(0x6_1000))],
  ])('un estado dañado, %s, se rechaza sin tocar ni el juego ni la partida', (_how, damage) => {
    const damaged = damage(emu.saveState()!);
    emu.write('main', EWRAM + 0x100, words(6));
    const save = new Uint8Array(0x2_0000).fill(3);
    emu.writeSaveRam(save);
    expect(emu.loadState(damaged)).toBe(false);
    expect(emu.read('main', { address: EWRAM + 0x100, length: 4 })!.u32(EWRAM + 0x100)).toBe(6);
    expect(Buffer.from(save).equals(emu.saveRam()!)).toBe(true);
    emu.write('main', EWRAM + 0x100, words(0));
  });

  /** Lo que lee el juego de su reloj: año, mes, día, día de la semana, hora, minuto y segundo, en BCD. */
  const clock = () => {
    run(2);
    const bits = emu.read('main', { address: CLOCK, length: CLOCK_BITS })!.raw;
    const [year, month, date, , hour, minute, second] = Array.from({ length: 7 }, (_, i) => {
      const bcd = bits.subarray(i * 8, i * 8 + 8).reduce((n, bit, at) => n | (bit << at), 0);
      return (bcd >> 4) * 10 + (bcd & 15);
    });
    return new Date(2000 + year, month - 1, date, hour, minute, second);
  };
  const behind = () => Math.abs(clock().getTime() - Date.now()) / 1000;

  test('el reloj del cartucho sigue al PC, aunque el juego vaya acelerado', () => {
    run(600);
    expect(behind()).toBeLessThanOrEqual(2);
  });

  test('se queda en la hora elegida, también tras cargar un estado de otra, y vuelve a la del PC', () => {
    const seen = (hour: number) => {
      const before = new Date();
      const now = clock();
      const after = new Date();
      expect(now.getHours()).toBe(hour);
      expect([before.getMinutes(), after.getMinutes()]).toContain(now.getMinutes());
      expect([before.getDate(), after.getDate()]).toContain(now.getDate());
    };
    for (const hour of [8, 13, 18, 22]) {
      emu.setClockHour(hour);
      seen(hour);
    }
    const night = emu.saveState()!;
    emu.setClockHour(8);
    seen(8);
    expect(emu.loadState(night)).toBe(true);
    seen(8);
    emu.setClockHour(null);
    expect(behind()).toBeLessThanOrEqual(2);
  });

  test('o se escribe todo o nada', () => {
    expect(
      emu.writeCode('main', [
        { address: LOOP, bytes: mov(4) },
        { address: EWRAM + 0x3_fffe, bytes: mov(4) },
      ]),
    ).toBe(false);
    run();
    expect(marks()).toEqual([1, 1]);
  });

  test('tras cargar un estado, la memoria se sigue leyendo', () => {
    const state = emu.saveState()!;
    emu.write('main', EWRAM + 0x100, words(5));
    expect(emu.loadState(state)).toBe(true);
    expect(emu.read('main', { address: EWRAM + 0x100, length: 4 })!.u32(EWRAM + 0x100)).toBe(0);
  });
});
