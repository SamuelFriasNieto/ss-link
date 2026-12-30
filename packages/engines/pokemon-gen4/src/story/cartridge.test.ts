import { describe, expect, test } from 'vitest';
import { dataFor, game as hgss, type Game } from '../game';
import { crc16, halfIsValid, lastHalf, lastSaved } from './cartridge';

const platinum = dataFor('platinum') as Game;
const OTHER = 0x40000;

/** Escribe una mitad entera: `mark` en su primer dato, y el pie con los contadores que tenga el juego. */
function save(sram: Uint8Array, { cartridgeSize, footer }: Game, at: number, mark: number, count: number, partCount = 0) {
  const dv = new DataView(sram.buffer);
  const end = at + cartridgeSize - footer.size;
  sram[at] = mark;
  dv.setUint32(end + footer.count, count, true);
  if (footer.partCount !== undefined) dv.setUint32(end + footer.partCount, partCount, true);
  dv.setUint32(end + footer.length, cartridgeSize, true);
  dv.setUint16(end + footer.crc, crc16(sram.subarray(at, end)), true);
}
const cartridge = () => new Uint8Array(0x80000);

describe.each([
  ['HeartGold/SoulSilver', hgss],
  ['Platino', platinum],
  ['Diamante', dataFor('diamond') as Game],
])('el último guardado de %s', (_, game) => {
  test('es el de la mitad que más veces se ha guardado, y se lee detrás de la cabecera del bloque', () => {
    const sram = cartridge();
    save(sram, game, 0, 7, 5);
    save(sram, game, OTHER, 9, 4);
    expect(lastHalf(sram, game)).toBe(0);
    expect(lastSaved(sram, game)!.u8(game.blockHeader)).toBe(7);
    save(sram, game, OTHER, 9, 6);
    expect(lastHalf(sram, game)).toBe(OTHER);
    expect(lastSaved(sram, game)!.u8(game.blockHeader)).toBe(9);
  });

  test('sin nada guardado, no hay', () => {
    expect(lastHalf(cartridge(), game)).toBeNull();
    expect(lastSaved(cartridge(), game)).toBeNull();
  });

  test('una mitad vale si cuadra con su pie', () => {
    const sram = cartridge();
    save(sram, game, 0, 7, 5);
    expect(halfIsValid(sram, 0, game)).toBe(true);
    expect(halfIsValid(sram, OTHER, game)).toBe(false);
    sram[100] ^= 1;
    expect(halfIsValid(sram, 0, game)).toBe(false);
  });
});

describe('los dos contadores de Platino', () => {
  test('con el general empatado, decide el de la parte, esté en la mitad que esté', () => {
    const sram = cartridge();
    save(sram, platinum, 0, 7, 5, 10);
    save(sram, platinum, OTHER, 9, 5, 11);
    expect(lastHalf(sram, platinum)).toBe(OTHER);
    save(sram, platinum, 0, 7, 5, 12);
    expect(lastHalf(sram, platinum)).toBe(0);
  });

  test('el general va primero', () => {
    const sram = cartridge();
    save(sram, platinum, 0, 7, 5, 99);
    save(sram, platinum, OTHER, 9, 6, 1);
    expect(lastHalf(sram, platinum)).toBe(OTHER);
  });

  test('el último a medio escribir no cuenta', () => {
    const sram = cartridge();
    save(sram, platinum, 0, 7, 5, 10);
    save(sram, platinum, OTHER, 9, 5, 11);
    sram[OTHER + 100] ^= 1;
    expect(lastHalf(sram, platinum)).toBe(0);
  });
});
