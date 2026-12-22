// Los iconos del menú de equipo, sacados de la ROM (ADR 0035): el primero de sus dos fotogramas.
import { ROM_PATHS, PALETTE_FILE } from '../tables';
import type { RomReader } from '@ss-link/core';
import type { Sprite, SpriteReader } from '@ss-link/family-pokemon';
import { type Narc, ncgr, nclr, openNarc, romFiles } from '@ss-link/system-nds';
import { type Icon, iconOf } from './icon-of';

/** El paquete de iconos (`poke_icon`), en el mismo sitio en todas las versiones. */
const ARCHIVE = ROM_PATHS.icons;
/** El archivo del paquete con las paletas de todos los iconos, de 16 colores cada una. */
const COLORS = 16;

/** Un fotograma, en baldosas de 8×8. El segundo va detrás. */
const SIZE = 32;
const TILE = 8;
const TILE_BYTES = (TILE * TILE) / 2;
const FRAME_BYTES = (SIZE * SIZE) / 2;

/** El primer fotograma. El color 0 es el fondo: transparente. Null si la imagen o la paleta no valen. */
function draw(image: Uint8Array, palettes: Uint8Array, palette: number): Sprite | null {
  const tiles = ncgr(image);
  const colors = nclr(palettes)?.slice(palette * COLORS, (palette + 1) * COLORS);
  if (!tiles || tiles.length < FRAME_BYTES || colors?.length !== COLORS) return null;
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const tile = Math.floor(y / TILE) * (SIZE / TILE) + Math.floor(x / TILE);
      const inTile = (y % TILE) * TILE + (x % TILE);
      const color = (tiles[tile * TILE_BYTES + (inTile >> 1)] >> ((inTile & 1) * 4)) & 0xf;
      if (color) rgba.set([...colors[color], 255], (y * SIZE + x) * 4);
    }
  return { width: SIZE, height: SIZE, rgba };
}

/** Lo que ya se ha pedido, por clave. Un fallo no se guarda: la próxima vez se vuelve a intentar. */
function remember<T>(known: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  const before = known.get(key);
  if (before) return before;
  const value = load();
  known.set(key, value);
  value.catch(() => known.delete(key));
  return value;
}

export function spriteReader(rom: RomReader): SpriteReader {
  const archives = new Map<string, Promise<Narc | null>>();
  const sprites = new Map<string, Promise<Sprite | null>>();

  async function read({ image, palette }: Icon): Promise<Sprite | null> {
    const archive = await remember(archives, ARCHIVE, async () => {
      const file = (await romFiles(rom)).open(ARCHIVE);
      return file && openNarc(file);
    });
    const tiles = await archive?.file(image);
    const palettes = await archive?.file(PALETTE_FILE);
    return tiles && palettes ? draw(tiles, palettes, palette) : null;
  }
  return {
    icon(look) {
      // Por su archivo y no por cómo es: los que se ven igual comparten icono, y no puede haber más que en la ROM.
      const which = iconOf(look);
      return remember(sprites, String(which.image), () => read(which)).catch(() => null);
    },
  };
}
