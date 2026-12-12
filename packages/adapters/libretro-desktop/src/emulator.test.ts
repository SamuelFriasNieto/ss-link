import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { inputValue, LibretroEmulator } from './emulator';
import { DEVICE_JOYPAD, DEVICE_POINTER, JOYPAD, POINTER } from './libretro-types';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'melondsds_libretro.dll');
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };

/** La ROM más pequeña que arranca: los dos procesadores se quedan dando vueltas en el sitio. */
function idleRom(): Uint8Array {
  const rom = new Uint8Array(0x20000);
  const view = new DataView(rom.buffer);
  rom.set([...'QUIETA'].map((c) => c.charCodeAt(0)), 0x00);
  rom.set([...'AAAA00'].map((c) => c.charCodeAt(0)), 0x0c);
  const program = (header: number, at: number, loadedAt: number) => {
    [at, loadedAt, loadedAt, 0x200].forEach((v, i) => view.setUint32(header + i * 4, v, true));
    view.setUint32(at, 0xeafffffe, true); // b .
  };
  program(0x20, 0x200, 0x02000000);
  program(0x30, 0x8000, 0x02380000);
  view.setUint32(0x80, rom.length, true);
  view.setUint32(0x84, 0x4000, true);
  return rom;
}

describe('inputValue', () => {
  const state = { buttons: (1 << JOYPAD.A) | (1 << JOYPAD.START), pointer: { x: 100, y: -200, pressed: true } };

  test('los botones salen de la máscara de bits', () => {
    expect(inputValue(state, 0, DEVICE_JOYPAD, JOYPAD.A)).toBe(1);
    expect(inputValue(state, 0, DEVICE_JOYPAD, JOYPAD.START)).toBe(1);
    expect(inputValue(state, 0, DEVICE_JOYPAD, JOYPAD.B)).toBe(0);
  });

  test('el puntero da coordenadas y si está pulsado', () => {
    expect(inputValue(state, 0, DEVICE_POINTER, POINTER.X)).toBe(100);
    expect(inputValue(state, 0, DEVICE_POINTER, POINTER.Y)).toBe(-200);
    expect(inputValue(state, 0, DEVICE_POINTER, POINTER.PRESSED)).toBe(1);
  });

  test('otros puertos y dispositivos no reciben nada', () => {
    expect(inputValue(state, 1, DEVICE_JOYPAD, JOYPAD.A)).toBe(0);
    expect(inputValue(state, 0, 99, 0)).toBe(0);
  });
});

describe.skipIf(!existsSync(DLL))('LibretroEmulator con el núcleo real', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const tempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-emu-'));
    dirs.push(dir);
    return dir;
  };

  test('sin juego cargado no hay memoria ni guardado, y descargar no falla', () => {
    const dir = tempDir();
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    expect(emu.regions()).toEqual([MAIN]);
    expect(emu.read('main')).toBeNull();
    expect(emu.saveRam()).toBeNull();
    expect(emu.writeSaveRam(new Uint8Array(4))).toBe(false);
    expect(emu.write('main', 0x02000000, new Uint8Array(4))).toBe(false);
    emu.unload();
    emu.unload();
  });

  test('con un juego en marcha, lo que se escribe en la memoria se lee, y solo se toca eso', () => {
    const dir = tempDir();
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    emu.load(idleRom(), 'quieta.nds');
    emu.runFrame();
    expect(emu.write('main', 0x02100000, Uint8Array.of(1, 2, 3, 4))).toBe(true);
    const view = emu.read('main')!;
    expect(view.u32(0x02100000)).toBe(0x04030201);
    expect(view.u32(0x020ffffc)).toBe(0);
    expect(view.u32(0x02100004)).toBe(0);
    expect(emu.write('iwram', 0x02100000, Uint8Array.of(1))).toBe(false);
    expect(emu.write('main', 0x02400000, Uint8Array.of(1))).toBe(false);
    emu.unload();
  });

  test('una región que no existe no se puede leer', () => {
    const dir = tempDir();
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    expect(emu.read('iwram')).toBeNull();
    emu.unload();
  });
});
