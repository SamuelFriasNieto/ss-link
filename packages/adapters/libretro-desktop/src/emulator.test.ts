import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { inputValue, LibretroEmulator } from './emulator';
import { ANALOG, DEVICE_ANALOG, DEVICE_JOYPAD, DEVICE_POINTER, JOYPAD, POINTER } from './libretro-types';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };

describe('inputValue', () => {
  const state = { buttons: (1 << JOYPAD.A) | (1 << JOYPAD.START), pointer: { x: 100, y: -200, pressed: true } };

  test('los botones salen de la máscara de bits', () => {
    expect(inputValue(state, 0, DEVICE_JOYPAD, 0, JOYPAD.A)).toBe(1);
    expect(inputValue(state, 0, DEVICE_JOYPAD, 0, JOYPAD.START)).toBe(1);
    expect(inputValue(state, 0, DEVICE_JOYPAD, 0, JOYPAD.B)).toBe(0);
  });

  test('el puntero da coordenadas y si está pulsado', () => {
    expect(inputValue(state, 0, DEVICE_POINTER, 0, POINTER.X)).toBe(100);
    expect(inputValue(state, 0, DEVICE_POINTER, 0, POINTER.Y)).toBe(-200);
    expect(inputValue(state, 0, DEVICE_POINTER, 0, POINTER.PRESSED)).toBe(1);
  });

  test('el joystick de la consola es el mando analógico izquierdo; el derecho está suelto', () => {
    const pushed = { ...state, stick: { x: 0x7fff, y: -300 } };
    expect(inputValue(pushed, 0, DEVICE_ANALOG, ANALOG.LEFT, ANALOG.X)).toBe(0x7fff);
    expect(inputValue(pushed, 0, DEVICE_ANALOG, ANALOG.LEFT, ANALOG.Y)).toBe(-300);
    expect(inputValue(pushed, 0, DEVICE_ANALOG, ANALOG.RIGHT, ANALOG.X)).toBe(0);
    expect(inputValue(pushed, 1, DEVICE_ANALOG, ANALOG.LEFT, ANALOG.X)).toBe(0);
  });

  test('sin joystick, está suelto', () => {
    expect(inputValue(state, 0, DEVICE_ANALOG, ANALOG.LEFT, ANALOG.X)).toBe(0);
  });

  test('otros puertos y dispositivos no reciben nada', () => {
    expect(inputValue(state, 1, DEVICE_JOYPAD, 0, JOYPAD.A)).toBe(0);
    expect(inputValue(state, 0, 99, 0, 0)).toBe(0);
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

  test('sin juego cargado no hay memoria, ni guardado, ni estados, y descargar no falla', () => {
    const dir = tempDir();
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    expect(emu.regions()).toEqual([MAIN]);
    expect(emu.read('main')).toBeNull();
    expect(emu.saveRam()).toBeNull();
    expect(emu.writeSaveRam(new Uint8Array(4))).toBe(false);
    expect(emu.write('main', 0x02000000, new Uint8Array(4))).toBe(false);
    expect(emu.coreVersion()).toMatch(/^melonDS DS \d/);
    expect(emu.saveState()).toBeNull();
    expect(emu.loadState(new Uint8Array(16))).toBe(false);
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
    // Solo un trozo: se lee con las mismas direcciones, y fuera de él no hay nada.
    const part = emu.read('main', { address: 0x02100000, length: 4 })!;
    expect(part.u32(0x02100000)).toBe(0x04030201);
    expect([part.size, part.u32(0x02100004), part.u32(0x020ffffc)]).toEqual([4, null, null]);
    expect(emu.read('main', { address: 0x023ffffe, length: 4 })).toBeNull();
    expect(emu.read('main', { address: 0x01fffffe, length: 4 })).toBeNull();
    expect(emu.write('iwram', 0x02100000, Uint8Array.of(1))).toBe(false);
    expect(emu.write('main', 0x02400000, Uint8Array.of(1))).toBe(false);
    emu.unload();
  });

  test('un fotograma que no se va a ver no da imagen, pero el juego avanza y suena igual', () => {
    const dir = tempDir();
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    let [images, sounds] = [0, 0];
    emu.onVideo(() => images++);
    emu.onAudio(() => sounds++);
    emu.load(idleRom(), 'quieta.nds');
    emu.runFrame();
    expect([images, sounds]).toEqual([1, 1]);
    emu.runFrame(false);
    emu.runFrame(false);
    expect([images, sounds]).toEqual([1, 3]);
    emu.runFrame(true);
    expect([images, sounds]).toEqual([2, 4]);
    emu.unload();
  });

  test('una región que no existe no se puede leer', () => {
    const dir = tempDir();
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    expect(emu.read('iwram')).toBeNull();
    emu.unload();
  });
});
