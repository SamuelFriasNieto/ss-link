// Estados de guardado con el núcleo real (ADR 0025). Archivo aparte: cada archivo de tests corre en su propio proceso,
// y el núcleo solo carga una ROM por proceso (ADR 0005). Que melonDS repone la memoria de guardado del estado al
// cargarlo se comprueba con el juego real (tools/), porque esta ROM no tiene memoria de guardado.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { LibretroEmulator } from './emulator';
import { seal } from './state-seal';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'melondsds_libretro.dll');
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const MARK = 0x02100000;

describe.skipIf(!existsSync(DLL))('estados de guardado con el núcleo real', () => {
  let dir = '';
  let emu: LibretroEmulator;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sslink-state-'));
    emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    emu.load(idleRom(), 'quieta.nds');
    for (let i = 0; i < 3; i++) emu.runFrame();
  });

  afterAll(() => {
    emu?.unload();
    rmSync(dir, { recursive: true, force: true });
  });

  test('cargar un estado devuelve la memoria al momento en que se guardó', () => {
    emu.write('main', MARK, Uint8Array.of(1, 1, 1, 1));
    const state = emu.saveState();
    expect(state).not.toBeNull();
    emu.write('main', MARK, Uint8Array.of(2, 2, 2, 2));
    emu.runFrame();
    expect(emu.loadState(state!)).toBe(true);
    expect(emu.read('main')!.u32(MARK)).toBe(0x01010101);
  });

  test('un punto de retorno devuelve el juego a ese momento, las veces que haga falta', () => {
    emu.write('main', MARK, Uint8Array.of(7, 7, 7, 7));
    const then = emu.checkpoint()!;
    for (let i = 0; i < 2; i++) {
      emu.write('main', MARK, Uint8Array.of(8, 8, 8, 8));
      emu.runFrame();
      expect(then.back()).toBe(true);
      expect(emu.read('main')!.u32(MARK)).toBe(0x07070707);
    }
  });

  test('un estado dañado del mismo tamaño se rechaza y el juego sigue como estaba', () => {
    const state = emu.saveState()!;
    emu.write('main', MARK, Uint8Array.of(4, 4, 4, 4));
    state.fill(0xff, state.length >> 1, (state.length >> 1) + 100); // melonDS lo aceptaría
    expect(emu.loadState(state)).toBe(false);
    expect(emu.read('main')!.u32(MARK)).toBe(0x04040404);
  });

  test('un estado con la segunda mitad a ceros (como tras un corte de luz) se rechaza: melonDS se quedaría colgado', () => {
    const state = emu.saveState()!;
    state.fill(0, state.length >> 1);
    expect(emu.loadState(state)).toBe(false);
  });

  test('un estado de otro tamaño se rechaza y el juego sigue como estaba', () => {
    emu.write('main', MARK, Uint8Array.of(3, 3, 3, 3));
    expect(emu.loadState(seal(new Uint8Array(1024)))).toBe(false); // sellado: lo tiene que rechazar el núcleo
    expect(emu.read('main')!.u32(MARK)).toBe(0x03030303);
  });
});
