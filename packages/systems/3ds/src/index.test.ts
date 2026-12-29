import { type Locale, romBytes } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { n3dsSystem } from './index';
import { cartridge } from './testing';

const header = (rom: Uint8Array, locale: Locale = 'es') => n3dsSystem.readHeader(romBytes(rom), locale);

describe('n3dsSystem', () => {
  test('es un sistema de 3DS, con todas las direcciones del juego en una región', () => {
    expect(n3dsSystem).toMatchObject({ kind: 'system', id: '3ds', extensions: ['.3ds', '.cci'] });
    const [main, ...rest] = n3dsSystem.memoryMap;
    expect(rest).toEqual([]);
    expect(main).toEqual({ name: 'main', base: 0x0010_0000, size: 0x3ff0_0000 }); // hasta 0x40000000
  });

  test('declara sus dos pantallas dentro de la imagen de 400×480: la táctil es más estrecha y va centrada', () => {
    expect(n3dsSystem.screens).toEqual([
      { x: 0, y: 0, width: 400, height: 240, touch: false },
      { x: 40, y: 240, width: 320, height: 240, touch: true },
    ]);
  });

  test('lee el código del juego y su nombre en inglés, el del icono', async () => {
    expect(await header(cartridge())).toEqual({ title: 'Pokémon Y', gameCode: 'EK2A' });
  });

  test('sin icono, el título es el código', async () => {
    expect(await header(cartridge({ productCode: 'CTR-P-EKJA', title: null }))).toEqual({ title: 'EKJA', gameCode: 'EKJA' });
  });

  test('una ROM cifrada dice por qué no sirve', async () => {
    await expect(header(cartridge({ encrypted: 'yes' }))).rejects.toThrow(/cifrada/);
    await expect(header(cartridge({ encrypted: 'yes' }), 'en')).rejects.toThrow(/encrypted/);
  });

  test('una que se dice cifrada pero ya no lo está vale: el emulador también la abre', async () => {
    expect(await header(cartridge({ encrypted: 'marked' }))).toEqual({ title: 'Pokémon Y', gameCode: 'EK2A' });
  });

  test('lo que no es un cartucho de 3DS no lo reconoce', async () => {
    expect(await header(new Uint8Array(8))).toBeNull();
    expect(await header(new Uint8Array(0x6000))).toBeNull();
    expect(await header(cartridge({ productCode: '' }))).toBeNull();
    expect(await header(cartridge().subarray(0, 0x4100))).toBeNull(); // cortada
  });

  test('tiene joystick', () => {
    expect(n3dsSystem.stick).toBe(true);
  });
});
