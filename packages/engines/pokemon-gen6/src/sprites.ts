// Los iconos de los Pokémon, sacados de la ROM (ADR 0035). Miden 40×30.
import type { RomReader } from '@ss-link/core';
import type { MonLook, Sprite, SpriteReader } from '@ss-link/family-pokemon';
import { lz11, paletteBitmap } from '@ss-link/system-3ds';
import { archives } from './game';
import icons from './icons.json';
import { romStore } from './rom-files';

const EGG = 944;
const forms: Partial<Record<number, number[]>> = icons.forms;
const female: Partial<Record<number, number>> = icons.female;

export function spriteReader(rom: RomReader): SpriteReader {
  const store = romStore(rom);
  const draw = (icon: number): Promise<Sprite | null> =>
    store.once(`icono ${icon}`, async () => {
      const file = await store.file(archives.icons, icon);
      const image = file && lz11(file);
      return image && paletteBitmap(image);
    });
  return {
    async icon({ species, form, egg, female: isFemale }: MonLook) {
      if (egg) return draw(EGG);
      const normal = species > 0 ? icons.normal[species] : undefined;
      if (normal === undefined) return null;
      const own = forms[species]?.[form] ?? (isFemale ? female[species] : undefined) ?? normal;
      return (await draw(own)) ?? draw(normal);
    },
  };
}
