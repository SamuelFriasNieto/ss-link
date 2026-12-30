import type { RomHeader, RomReader, SystemPlugin } from '@ss-link/core';
import { soundPacing } from './sound-pacing';

const HEADER_SIZE = 0x200;
const GAME_CODE = /^[A-Z0-9]{4}$/;

const ascii = (bytes: Uint8Array) =>
  String.fromCharCode(...bytes)
    .replace(/\0+$/, '')
    .trim();

/** Cabecera de una ROM de DS: título en 0x00–0x0B y código del juego en 0x0C–0x0F. */
async function readHeader(rom: RomReader): Promise<RomHeader | null> {
  const header = await rom.read(0, HEADER_SIZE);
  if (header.length < HEADER_SIZE) return null;
  const gameCode = String.fromCharCode(...header.subarray(0x0c, 0x10));
  if (!GAME_CODE.test(gameCode)) return null;
  return { title: ascii(header.subarray(0x00, 0x0c)), gameCode };
}

/** Nintendo DS: 4 MiB de RAM principal desde 0x02000000. */
export const ndsSystem: SystemPlugin = {
  kind: 'system',
  id: 'nds',
  name: 'Nintendo DS',
  extensions: ['.nds'],
  memoryMap: [{ name: 'main', base: 0x02000000, size: 0x400000 }],
  screens: [
    { x: 0, y: 0, width: 256, height: 192, touch: false },
    { x: 0, y: 192, width: 256, height: 192, touch: true },
  ],
  readHeader,
  soundPacing: (rom) => soundPacing(rom),
};

export { drawTiles, ncgr, nclr, openNarc, romFiles, type Narc, type RomFiles } from './files';
export { openOverlay, type Overlay } from './overlays';
export { openArm9 } from './arm9';
export { CodeFinder, fingerprint, inRam, RAM, type Fingerprint } from './code-finder';
export { assemble, type Assembled, callTo } from './thumb-asm';
export { CodeHooks, type HookedCode, type Hooks, type HookSite } from './code-hooks';
export { CALLER_SIZE, type FreeArea, freeMemory, type GameCall, GameCaller } from './game-call';
export { type Camera, project, SCREEN, type Vec } from './camera';
