import { romBytes } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { ndsSystem } from './index';

function header(title: string, code: string): Uint8Array {
  const rom = new Uint8Array(0x200);
  rom.set(
    [...title].map((c) => c.charCodeAt(0)),
    0x00,
  );
  rom.set(
    [...code].map((c) => c.charCodeAt(0)),
    0x0c,
  );
  return rom;
}

describe('ndsSystem', () => {
  test('es un sistema de DS con la RAM principal en 0x02000000', () => {
    expect(ndsSystem).toMatchObject({ kind: 'system', id: 'nds', extensions: ['.nds'] });
    expect(ndsSystem.memoryMap).toEqual([{ name: 'main', base: 0x02000000, size: 0x400000 }]);
  });

  test('declara sus dos pantallas dentro de la imagen: la de arriba y, debajo, la táctil', () => {
    expect(ndsSystem.screens).toEqual([
      { x: 0, y: 0, width: 256, height: 192, touch: false },
      { x: 0, y: 192, width: 256, height: 192, touch: true },
    ]);
  });

  test('lee el título y el código del juego de la cabecera, y no lee nada más', async () => {
    const rom = romBytes(header('POKEMON SS', 'IPGS'));
    const reads: number[][] = [];
    const spied = { read: (offset: number, length: number) => (reads.push([offset, length]), rom.read(offset, length)) };
    expect(await ndsSystem.readHeader(spied, 'es')).toEqual({ title: 'POKEMON SS', gameCode: 'IPGS' });
    expect(reads).toEqual([[0, 0x200]]);
  });

  test('dice cómo llevar el sonido a su ritmo, si reconoce el programa de sonido del juego', () => {
    expect(ndsSystem.soundPacing?.(header('POKEMON SS', 'IPGS'))).toBeNull();
  });

  test('una cabecera demasiado corta o sin código válido no es una ROM de DS', async () => {
    expect(await ndsSystem.readHeader(romBytes(new Uint8Array(8)), 'es')).toBeNull();
    expect(await ndsSystem.readHeader(romBytes(new Uint8Array(0x200)), 'es')).toBeNull();
  });
});
