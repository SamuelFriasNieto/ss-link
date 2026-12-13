// Los sprites de la pantalla de datos, sacados de la ROM (ADR 0035): el primer fotograma del sprite frontal de combate.
import type { RomReader } from '@ss-link/core';
import type { Sprite, SpriteReader } from '@ss-link/family-pokemon';
import { type Narc, ncgr, nclr, openNarc, romFiles, type RomFiles } from '@ss-link/system-nds';
import { filesOf, type SpriteFiles } from './files-of';

/** Un fotograma. La imagen trae dos, uno al lado del otro; el segundo es el de la animación. */
const SIZE = 80;

/**
 * Las imágenes van cifradas: cada palabra de 16 bits, XOR con un generador que empieza en la primera. Es el cifrado de
 * Platino, HeartGold y SoulSilver; en Diamante y Perla va del final al principio.
 */
function decrypt(data: Uint8Array): Uint8Array {
  const out = data.slice(0, data.length & ~1);
  const v = new DataView(out.buffer);
  let seed = out.length ? v.getUint16(0, true) : 0;
  for (let i = 0; i < out.length; i += 2) {
    v.setUint16(i, v.getUint16(i, true) ^ (seed & 0xffff), true);
    seed = (Math.imul(seed, 0x41c64e6d) + 0x6073) >>> 0;
  }
  return out;
}

/** El primer fotograma con su paleta. El color 0 es el fondo: transparente. Null si la imagen o la paleta no valen. */
function draw(image: Uint8Array, palette: Uint8Array): Sprite | null {
  const picture = ncgr(image);
  const colors = nclr(palette);
  if (!picture || !colors || colors.length < 16 || picture.width < SIZE || picture.height < SIZE) return null;
  const pixels = decrypt(picture.data);
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const at = y * picture.width + x;
      const color = (pixels[at >> 1] >> ((at & 1) * 4)) & 0xf;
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
  const files = new Map<string, Promise<RomFiles>>();
  const archives = new Map<string, Promise<Narc | null>>();
  const sprites = new Map<string, Promise<Sprite | null>>();

  const archiveAt = (path: string) =>
    remember(archives, path, async () => {
      const file = (await remember(files, 'rom', () => romFiles(rom))).open(path);
      return file && openNarc(file);
    });

  async function read(which: SpriteFiles): Promise<Sprite | null> {
    const archive = await archiveAt(which.archive);
    if (!archive) return null;
    const own = await archive.file(which.image);
    const image = own?.length ? own : await archive.file(which.otherImage);
    const palette = await archive.file(which.palette);
    return image && palette && draw(image, palette);
  }
  return {
    front(look) {
      // Por sus archivos y no por cómo es: los que se ven igual comparten sprite, y no puede haber más que en la ROM.
      const which = filesOf(look);
      return remember(sprites, `${which.archive}:${which.image}:${which.palette}`, () => read(which)).catch(() => null);
    },
  };
}
