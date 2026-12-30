// Cambiar código que el juego ya ha ejecutado, con el núcleo real (ADR 0037). Archivo aparte: cada archivo de tests corre
// en su propio proceso, y el núcleo solo carga una ROM por proceso (ADR 0005).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const MARK = 0x02100000;

/** En vez de quedarse en el sitio, el ARM9 deja `value` en `MARK`: mov r0, #MARK; mov r1, #value; str r1, [r0]; b . */
const marks = (value: number) => new Uint8Array(Uint32Array.of(0xe3a00621, 0xe3a01000 | value, 0xe5801000, 0xeafffffe).buffer);

describe.skipIf(!existsSync(DLL))('writeCode con el núcleo real', () => {
  let dir = '';
  let emu: LibretroEmulator;
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) emu.runFrame();
  };
  const mark = () => emu.read('main', { address: MARK, length: 4 })!.u32(MARK);

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sslink-code-'));
    emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    emu.load(idleRom(), 'quieta.nds');
    run(3);
  });

  afterAll(() => {
    emu?.unload();
    rmSync(dir, { recursive: true, force: true });
  });

  test('el juego ejecuta el código nuevo aunque ya hubiera ejecutado el de antes', () => {
    emu.write('main', MAIN.base, marks(1));
    run(3);
    expect(mark()).toBe(0); // con `write` sigue con su copia: por eso existe `writeCode`

    expect(emu.writeCode('main', [{ address: MAIN.base, bytes: marks(2) }])).toBe(true);
    run(3);
    expect(mark()).toBe(2);
  });

  test('o se escribe todo o nada: si un trozo no cabe, el juego sigue igual', () => {
    const before = emu.read('main', { address: MAIN.base, length: 16 })!.raw;
    const pieces = [
      { address: MAIN.base, bytes: marks(3) },
      { address: 0x023ffffe, bytes: marks(3) },
    ];
    expect(emu.writeCode('main', pieces)).toBe(false);
    expect(emu.read('main', { address: MAIN.base, length: 16 })!.raw).toEqual(before);
  });

  test('sin esa región no escribe nada', () => {
    expect(emu.writeCode('otra', [{ address: MAIN.base, bytes: marks(4) }])).toBe(false);
  });
});
