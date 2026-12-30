import type { RomReader } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { openOverlay } from './overlays';
import { blz, overlayRom } from './testing';

const reader = (rom: Uint8Array): RomReader => ({ read: async (offset, length) => rom.slice(offset, offset + length) });
const code = Uint8Array.from({ length: 600 }, (_, i) => (i < 40 ? i * 7 : i % 13));

describe('openOverlay', () => {
  test('da el código y dónde lo carga el juego', async () => {
    const rom = overlayRom([
      { id: 3, base: 0x02200000, file: Uint8Array.of(1) },
      { id: 12, base: 0x02237900, file: code },
    ]);
    expect(await openOverlay(reader(rom), 12)).toEqual({ base: 0x02237900, code });
  });

  test('lo descomprime si va comprimido', async () => {
    const file = blz(code);
    expect(file.length).toBeLessThan(code.length / 2);
    const rom = overlayRom([{ id: 12, base: 0x02237900, file, compressed: true }]);
    expect(await openOverlay(reader(rom), 12)).toEqual({ base: 0x02237900, code });
  });

  test('lo que no está o no cuadra es null, nunca basura', async () => {
    const file = blz(code);
    const broken = (change: (f: Uint8Array) => void) => {
      const f = file.slice();
      change(f);
      return openOverlay(reader(overlayRom([{ id: 12, base: 0, file: f, compressed: true }])), 12);
    };
    expect(await openOverlay(reader(overlayRom([{ id: 1, base: 0, file: code }])), 12)).toBeNull();
    expect(await openOverlay(reader(new Uint8Array(0x20)), 12)).toBeNull();
    expect(await openOverlay(reader(new Uint8Array(0x400)), 12)).toBeNull();
    expect(await broken((f) => f.fill(0xff, f.length - 8, f.length - 4))).toBeNull(); // tamaños imposibles
    expect(await broken((f) => f.fill(0xff, f.length - 4))).toBeNull(); // demasiado grande
    expect(await broken((f) => f.fill(0xff, 0, f.length - 8))).toBeNull(); // copia de más allá del final
  });
});
