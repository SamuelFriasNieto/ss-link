// Los iconos de los Pokémon, sacados de la ROM (ADR 0035). Miden 40×30.
import type { RomReader } from '@ss-link/core';
import type { MonLook, Sprite, SpriteReader } from '@ss-link/family-pokemon';
import { lz11, paletteBitmap } from '@ss-link/system-3ds';
import type { ProgramData } from './programs';
import { romStore } from './rom-files';

export function spriteReader(rom: RomReader, { archives, icons }: ProgramData): SpriteReader {
  const store = romStore(rom);
  const draw = (icon: number): Promise<Sprite | null> =>
    store.once(`icono ${icon}`, async () => {
      const file = await store.file(archives.icons.archive, icon);
      const image = file && lz11(file);
      return image && paletteBitmap(image);
    });
  return {
    async icon({ species, form, egg, female: isFemale }: MonLook) {
      if (egg) return draw(archives.icons.egg);
      const normal = species > 0 ? icons.normal[species] : undefined;
      if (normal === undefined) return null;
      const own = icons.forms[species]?.[form] ?? (isFemale ? icons.female[species] : undefined) ?? normal;
      return (await draw(own)) ?? draw(normal);
    },
  };
}
