import type { RomHeader, RomReader, SystemPlugin } from '@ss-link/core';
import { soundPacing } from './sound-pacing';

export * from './tiles';

const HEADER_SIZE = 0xc0;
const TITLE = { at: 0xa0, size: 12 } as const;
const CODE = { at: 0xac, size: 4 } as const;
/** Toda cabecera de GBA lleva este valor ahí: la consola no arranca sin él. */
const FIXED = { at: 0xb2, value: 0x96 } as const;
const GAME_CODE = /^[A-Z0-9]{4}$/;

const ascii = (bytes: Uint8Array, { at, size }: { at: number; size: number }) => String.fromCharCode(...bytes.subarray(at, at + size));

/** Cabecera de una ROM de GBA: el título en 0xA0–0xAB y el código del juego en 0xAC–0xAF. */
async function readHeader(rom: RomReader): Promise<RomHeader | null> {
  const header = await rom.read(0, HEADER_SIZE);
  if (header.length < HEADER_SIZE || header[FIXED.at] !== FIXED.value) return null;
  const gameCode = ascii(header, CODE);
  if (!GAME_CODE.test(gameCode)) return null;
  return { title: ascii(header, TITLE).replace(/\0.*$/s, '').trim(), gameCode };
}

/**
 * Game Boy Advance. Una sola región con huecos (ADR 0074): 256 KB de RAM en 0x02000000, 32 KB en 0x03000000 y, desde
 * 0x08000000, la ROM, de hasta 32 MB. Entre medias no se lee nada.
 */
export const gbaSystem: SystemPlugin = {
  kind: 'system',
  id: 'gba',
  name: 'Game Boy Advance',
  extensions: ['.gba'],
  memoryMap: [{ name: 'main', base: 0x0200_0000, size: 0x0a00_0000 - 0x0200_0000 }],
  screens: [{ x: 0, y: 0, width: 240, height: 160, touch: false }],
  withoutXY: true,
  clockSetInGame: true,
  readHeader,
  soundPacing,
};
