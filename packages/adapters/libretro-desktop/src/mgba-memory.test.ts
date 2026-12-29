// La GBA con el núcleo de verdad (ADR 0074 y 0080): su memoria, el código que se cambia en marcha y volver atrás. Archivo
// aparte: cada uno corre en su proceso, y el núcleo solo carga una ROM (ADR 0005).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { openEmulator } from './cores';
import type { LibretroEmulator } from './emulator';

const CORES = join(__dirname, '..', '..', '..', '..', 'cores');
const MAIN = { name: 'main', base: 0x0200_0000, size: 0x0800_0000 };
const [EWRAM, IWRAM, ROM] = [0x0200_0000, 0x0300_0000, 0x0800_0000];
/** Donde la ROM de prueba tiene el `mov r3, #1` de su bucle. */
const LOOP = ROM + 0xe0;

const words = (...list: number[]) => new Uint8Array(Uint32Array.from(list).buffer);
/** mov r3, #value */
const mov = (value: number) => words(0xe3a03000 | value);

/** Copia una función a la RAM y da vueltas: cada vez, la ROM deja un 1 en EWRAM, y la función, otro en la palabra de al lado. */
function loopRom(): Uint8Array {
  const rom = new Uint8Array(0x400);
  rom.set(words(0xea00002e)); // b 0x080000C0, tras la cabecera
  rom[0xb2] = 0x96;
  rom.set(words(
    0xe3a00402, // mov r0, #0x02000000
    0xe3a01403, // mov r1, #0x03000000
    0xe59f2024, 0xe5812000, // la función, palabra a palabra: ldr r2, […]; str r2, [r1, …]
    0xe59f2020, 0xe5812004,
    0xe59f201c, 0xe5812008,
    0xe3a03001, // E0: mov r3, #1
    0xe5803000, //     str r3, [r0]
    0xe1a0e00f, //     mov lr, pc
    0xe1a0f001, //     mov pc, r1
    0xeafffffa, //     b E0
    0xe3a03001, 0xe5803004, 0xe1a0f00e, // la función: mov r3, #1; str r3, [r0, #4]; mov pc, lr
  ), 0xc0);
  return rom;
}

describe.skipIf(!existsSync(join(CORES, 'mgba_libretro.dll')))('la GBA con el núcleo real', () => {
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
    expect(emu.zones()).toEqual([{ address: EWRAM, length: 0x4_0000 }, { address: IWRAM, length: 0x8000 }, { address: ROM, length: 0x400 }]);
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
    expect(emu.writeCode('main', [{ address: LOOP, bytes: mov(2) }, { address: IWRAM, bytes: mov(3) }])).toBe(true);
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

  test('o se escribe todo o nada', () => {
    expect(emu.writeCode('main', [{ address: LOOP, bytes: mov(4) }, { address: EWRAM + 0x3_fffe, bytes: mov(4) }])).toBe(false);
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
