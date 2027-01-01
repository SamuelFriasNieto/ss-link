// Los nombres del juego (movimientos, habilidades, objetos y sitios), sacados de los textos de la ROM (ADR 0042), en el
// idioma de la partida.
import type { RomReader } from '@ss-link/core';
import { decodeMessages6, type GameText } from '@ss-link/family-pokemon';
import type { Language } from './language';
import type { Archives } from './programs';
import { romStore } from './rom-files';

export function gameText(rom: RomReader, archives: Archives, language: Language): GameText {
  const store = romStore(rom);
  const texts = (name: keyof Archives['texts'], inLanguage: number) =>
    store.once(`textos ${inLanguage} ${name}`, async () => {
      const { file, count } = archives.texts[name];
      const archive = archives.messages[inLanguage];
      const bytes = archive === undefined ? null : await store.file(archive, file);
      const list = bytes && decodeMessages6(bytes);
      return list?.length === count ? list : null;
    });
  const mapTable = () =>
    store.once('mapas', async () => {
      const { archive, table, count, size } = archives.maps;
      const bytes = await store.file(archive, table);
      return bytes?.length === count * size ? new DataView(bytes.buffer, bytes.byteOffset, bytes.length) : null;
    });
  return {
    generation: 6,
    names: async (kind) => texts(kind, await language.known()),
    async place(mapId) {
      const { count, size, place, placeMask } = archives.maps;
      const now = language.now();
      if (now === null || !Number.isInteger(mapId) || mapId < 0 || mapId >= count) return null;
      const n = (await mapTable())?.getUint16(mapId * size + place, true);
      return (n !== undefined && (await texts('place', now))?.[n & placeMask]) || null;
    },
  };
}
