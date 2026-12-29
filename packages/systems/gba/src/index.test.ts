import { romBytes } from '@ss-link/core';
import { expect, test } from 'vitest';
import { gbaSystem } from './index';

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** Una cabecera de GBA: el título en 0xA0, el código en 0xAC y, en 0xB2, el valor que llevan todas. */
function header({ title = 'POKEMON EMER', code = 'BPES', fixed = 0x96 } = {}): Uint8Array {
  const rom = new Uint8Array(0x200);
  rom.set(ascii(title), 0xa0);
  rom.set(ascii(code), 0xac);
  rom[0xb2] = fixed;
  return rom;
}

test('es una consola de una pantalla, sin táctil, joystick ni botones X e Y', () => {
  expect(gbaSystem).toMatchObject({ kind: 'system', id: 'gba', name: 'Game Boy Advance', extensions: ['.gba'] });
  expect(gbaSystem.screens).toEqual([{ x: 0, y: 0, width: 240, height: 160, touch: false }]);
  expect(gbaSystem.stick).toBeUndefined();
  expect(gbaSystem.withoutXY).toBe(true);
  expect(gbaSystem.clockSetInGame).toBe(true);
});

test('su memoria es una sola región, desde la RAM hasta el final de la ROM más grande', () => {
  expect(gbaSystem.memoryMap).toEqual([{ name: 'main', base: 0x0200_0000, size: 0x0800_0000 }]);
});

test('lee el título y el código del juego de la cabecera, y no lee nada más', async () => {
  const rom = romBytes(header());
  const reads: number[][] = [];
  const spied = { read: (offset: number, length: number) => (reads.push([offset, length]), rom.read(offset, length)) };
  expect(await gbaSystem.readHeader(spied, 'es')).toEqual({ title: 'POKEMON EMER', gameCode: 'BPES' });
  expect(reads).toEqual([[0, 0xc0]]);
  expect(await gbaSystem.readHeader(romBytes(header({ title: 'CORTO' })), 'es')).toMatchObject({ title: 'CORTO' });
});

test('sin el valor fijo, sin un código válido o demasiado corta, no es una ROM de GBA', async () => {
  for (const rom of [header({ fixed: 0 }), header({ code: 'bp\0\0' }), header().subarray(0, 0xb0), new Uint8Array(0)]) {
    expect(await gbaSystem.readHeader(romBytes(rom), 'es')).toBeNull();
  }
});
