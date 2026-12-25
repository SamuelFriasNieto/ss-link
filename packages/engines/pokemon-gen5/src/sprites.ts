// Los iconos del menú de equipo, sacados de la ROM (ADR 0035): el primero de sus dos fotogramas. Qué archivo y qué paleta
// son los de cada uno sale de dos funciones del juego (en `IRAS`, `0x0201BAD8` y `0x0201BB78`).
import type { RomReader } from '@ss-link/core';
import type { MonLook, Sprite, SpriteReader } from '@ss-link/family-pokemon';
import { drawTiles, ncgr, nclr } from '@ss-link/system-nds';
import { program } from './game';
import { romStore } from './rom-files';
import { formOf, isSpecies } from './species';

const PALETTE_FILE = 0;
const COLORS = 16;
const SIZE = 32;
/** Los primeros archivos son la paleta y las animaciones. Detrás, dos por icono: el normal y el de la hembra, casi siempre vacío. */
const FIRST = 7;
/** Los iconos van por el número de la especie, y tras ellas los dos huevos y las formas. */
const EGG = 650;
const MANAPHY = 490;
const MANAPHY_EGG = 651;
const FORMS = 652;

export function spriteReader(rom: RomReader): SpriteReader {
  const store = romStore(rom);

  const draw = (icon: number, female: boolean): Promise<Sprite | null> =>
    store.once(`icono ${icon} ${female}`, async () => {
      const image = await store.file(program.archives.icons, FIRST + icon * 2 + (female ? 1 : 0));
      const palettes = await store.file(program.archives.icons, PALETTE_FILE);
      const tiles = image && ncgr(image);
      const palette = (female ? program.icons.female[icon] : undefined) ?? Number(program.icons.palettes[icon]);
      const colors = palettes && nclr(palettes)?.slice(palette * COLORS, (palette + 1) * COLORS);
      const rgba = tiles && colors && drawTiles(tiles, colors, SIZE, SIZE);
      return rgba ? { width: SIZE, height: SIZE, rgba } : null;
    });

  async function icon({ species, form, egg, female }: MonLook): Promise<Sprite | null> {
    if (egg) return draw(species === MANAPHY ? MANAPHY_EGG : EGG, false);
    if (!isSpecies(species)) return null;
    const own = (await formOf(store, species, form)).icon;
    // Lo que esta ROM no trae (una forma de Blanco 2 y Negro 2, la de un amigo) sale con el icono normal.
    return (own !== null ? await draw(FORMS + own, false) : null) ?? (female ? await draw(species, true) : null) ?? draw(species, false);
  }
  return { icon: (look) => icon(look).catch(() => null) };
}
