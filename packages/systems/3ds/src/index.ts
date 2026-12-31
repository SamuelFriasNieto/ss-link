import type { Locale, RomHeader, RomReader, SystemPlugin } from '@ss-link/core';
import { ascii, type Game, openGame, UNIT, view } from './cartridge';
import { texts } from './texts';

export { type Garc, lz11, openGarc, paletteBitmap, type RomFiles, romFiles } from './files';

/** Del juego (NCCH). `ownerId` está en la parte que se cifra: si repite el identificador del título, es que se lee. */
const GAME = { titleId: 0x118, productCode: 0x150, flags: 0x18f, files: 0x1a0, ownerId: 0x400 } as const;
const NOT_ENCRYPTED = 0x04;
const PRODUCT_CODE = /^[A-Z]{3}-[A-Z]-([A-Z0-9]{4})$/;
/** La lista de archivos del programa (ExeFS): 8 fichas de 16 bytes. Lo que hay en ella se cuenta desde su final. */
const FILES = { size: 0x200, entries: 8, entry: 16 } as const;
/** El icono (SMDH): sus nombres cortos, uno por idioma y en UTF-16. El segundo es el inglés. */
const ICON = { english: 0x208, nameSize: 0x80 } as const;

const titleIdOf = ({ header }: Game) => view(header).getBigUint64(GAME.titleId, true);

/** Como el emulador: hay copias descifradas que siguen diciendo que están cifradas. */
const isEncrypted = (game: Game) => !(game.header[GAME.flags] & NOT_ENCRYPTED) && view(game.header).getBigUint64(GAME.ownerId, true) !== titleIdOf(game);

/** El nombre del juego en inglés, el que enseña el menú de la consola, o null. */
async function nameOf(rom: RomReader, { at, header }: Game): Promise<string | null> {
  const files = view(header).getUint32(GAME.files, true) * UNIT;
  if (!files) return null;
  const list = await rom.read(at + files, FILES.size);
  if (list.length < FILES.size) return null;
  for (let e = 0; e < FILES.entries * FILES.entry; e += FILES.entry) {
    if (ascii(list, e, 8) !== 'icon') continue;
    const icon = await rom.read(at + files + FILES.size + view(list).getUint32(e + 8, true), ICON.english + ICON.nameSize);
    if (icon.length < ICON.english + ICON.nameSize || ascii(icon, 0, 4) !== 'SMDH') return null;
    const letters = Array.from({ length: ICON.nameSize / 2 }, (_, i) => view(icon).getUint16(ICON.english + i * 2, true));
    return (
      String.fromCharCode(...letters)
        .replace(/\0.*$/s, '')
        .trim() || null
    );
  }
  return null;
}

/** El código es el de 4 letras del cartucho: el final de «CTR-P-EK2A». */
async function readHeader(rom: RomReader, locale: Locale): Promise<RomHeader | null> {
  const game = await openGame(rom);
  const gameCode = game && PRODUCT_CODE.exec(ascii(game.header, GAME.productCode, 16))?.[1];
  if (!gameCode) return null;
  if (isEncrypted(game)) throw new Error(texts[locale].encrypted);
  return { title: (await nameOf(rom, game)) ?? gameCode, gameCode };
}

/**
 * Nintendo 3DS. Un juego ve su memoria en zonas sueltas (el programa desde 0x00100000, sus datos desde 0x08000000…) que
 * cambian mientras se juega: aquí son una sola región con huecos (ADR 0074).
 */
export const n3dsSystem: SystemPlugin = {
  kind: 'system',
  id: '3ds',
  name: 'Nintendo 3DS',
  extensions: ['.3ds', '.cci'],
  memoryMap: [{ name: 'main', base: 0x0010_0000, size: 0x4000_0000 - 0x0010_0000 }],
  screens: [
    { x: 0, y: 0, width: 400, height: 240, touch: false },
    { x: 40, y: 240, width: 320, height: 240, touch: true },
  ],
  stick: true,
  readHeader,
};

export { ArmFinder, type Fingerprint, fingerprint } from './arm-finder';
export { assemble, type Assembled, callTo, jumpTo } from './arm-asm';
export { project, type Vec3 } from './camera';
export { CodeHooks, type Hooks, type HookSite } from './code-hooks';
export { CALLER_SIZE, type CallPlace, type GameCall, GameCaller } from './game-call';
export { freeBlocks, largestFree } from './heap';
export { controlMemory, OwnMemory } from './own-memory';
export { programTails, type Tail } from './program';
export { loadedModules, moduleSegment } from './modules';
