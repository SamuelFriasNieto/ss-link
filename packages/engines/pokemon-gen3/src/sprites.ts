// Los iconos del menú de equipo, de la ROM (ADR 0035): el primero de sus dos fotogramas.
import { internalSpecies3, type MonLook, type Sprite, type SpriteReader } from '@ss-link/family-pokemon';
import { drawTiles, rgb15 } from '@ss-link/system-gba';
import type { Cartridge } from './cartridge';
import { cartridge as header } from './game';

const SIZE = 32;
/** 32×32 píxeles, a medio byte cada uno. */
const FRAME = 0x200;
const COLORS = 16;
/** Detrás de las especies, el huevo; y detrás de él, las letras de Unown desde la B: la A es la de la especie. */
const EGG = 412;
const [UNOWN, UNOWN_FORMS] = [201, 28];
const [DEOXYS, SPEED] = [386, 3];
/** Deoxys lleva dos iconos seguidos: el normal y el de Velocidad, que es la forma de Esmeralda. */
const DEOXYS_SPEED_AT = 2 * FRAME;

/** Qué icono es, en la tabla del juego, y dónde empieza dentro de él. Lo que Esmeralda no trae sale con el normal. */
function iconOf({ species, form, egg }: MonLook): { index: number; at: number } | null {
  if (egg) return { index: EGG, at: 0 };
  if (species === UNOWN && form > 0 && form < UNOWN_FORMS) return { index: EGG + form, at: 0 };
  const index = internalSpecies3(species);
  return index === null ? null : { index, at: species === DEOXYS && form === SPEED ? DEOXYS_SPEED_AT : 0 };
}

export function spriteReader(rom: Cartridge): SpriteReader {
  const draw = (index: number, at: number) =>
    rom.once<Sprite>(`icono ${index} ${at}`, async () => {
      const tiles = await rom.bytes((await rom.pointer((await rom.table('icons')) + index * 4)) + at, FRAME);
      const palette = (await rom.bytes((await rom.table('iconPalettes')) + index, 1)).getUint8(0);
      const colors = await rom.bytes(await rom.pointer((await rom.table('palettes')) + palette * header.paletteRow), COLORS * 2);
      const rgba = drawTiles(
        new Uint8Array(tiles.buffer, tiles.byteOffset, FRAME),
        Array.from({ length: COLORS }, (_, i) => rgb15(colors.getUint16(i * 2, true))),
        SIZE,
      );
      return { width: SIZE, height: SIZE, rgba };
    });

  return {
    async icon(look) {
      const which = iconOf(look);
      return which && draw(which.index, which.at);
    },
  };
}
