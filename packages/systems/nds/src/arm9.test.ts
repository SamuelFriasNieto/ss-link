import type { RomReader } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { openArm9 } from './arm9';
import { ARM9_PREFIX, ndsRom, withArm9 } from './testing';

const reader = (rom: Uint8Array): RomReader => ({ read: async (offset, length) => rom.slice(offset, offset + length) });
const body = Uint8Array.from({ length: 900 }, (_, i) => (i < 60 ? i * 5 : i % 11));
const LOAD = 0x02000000;

describe('openArm9', () => {
  test('da el código principal y dónde lo carga el juego', async () => {
    const arm9 = await openArm9(reader(withArm9(ndsRom({}), body, { load: LOAD })));
    expect(arm9?.base).toBe(LOAD);
    expect(arm9?.code.subarray(ARM9_PREFIX)).toEqual(body);
  });

  test('lo descomprime si va comprimido, con lo de delante tal cual', async () => {
    const rom = withArm9(ndsRom({}), body, { load: LOAD, compressed: true });
    const plain = await openArm9(reader(withArm9(ndsRom({}), body, { load: LOAD })));
    const arm9 = await openArm9(reader(rom));
    expect(arm9?.code.length).toBe(ARM9_PREFIX + body.length);
    expect(arm9?.code.subarray(ARM9_PREFIX)).toEqual(body);
    expect(arm9?.code.subarray(0, 0x20)).toEqual(plain?.code.subarray(0, 0x20));
  });

  test('lo que no cuadra es null, nunca basura', async () => {
    const rom = withArm9(ndsRom({}), body, { load: LOAD, compressed: true });
    const broken = (change: (r: Uint8Array) => void) => {
      const r = rom.slice();
      change(r);
      return openArm9(reader(r));
    };
    expect(await openArm9(reader(new Uint8Array(0x20)))).toBeNull(); // sin cabecera
    expect(await broken((r) => r.fill(0, 0x2c, 0x30))).toBeNull(); // sin código
    expect(await broken((r) => r.fill(0xff, 0x2c, 0x30))).toBeNull(); // más grande que la memoria
    expect(await broken((r) => r.fill(0xff, r.length - 8, r.length - 4))).toBeNull(); // tamaños imposibles
  });

  test('sin la marca de los parámetros del código, se da tal cual', async () => {
    const rom = withArm9(ndsRom({}), body, { load: LOAD, params: false });
    expect((await openArm9(reader(rom)))?.code.subarray(ARM9_PREFIX)).toEqual(body);
  });
});
