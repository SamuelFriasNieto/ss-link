// Los nombres del juego (movimientos, habilidades, objetos y sitios), sacados de los textos de la ROM (ADR 0042).
import type { RomReader } from '@ss-link/core';
import type { GameText } from '@ss-link/family-pokemon';
import { program } from './game';
import { romStore } from './rom-files';

/** La tabla de zonas, un registro por mapa: aquí solo hace falta en qué byte está su sitio. */
const ZONE = { size: 0x30, place: 0x1a };
/** El sitio 0 es «－－－»: el mapa no tiene. */
const NOWHERE = 0;

export function gameText(rom: RomReader): GameText {
  const store = romStore(rom);
  const zones = () =>
    store.once('zonas', async () => {
      const table = await store.file(program.archives.zones, 0);
      return table?.length === program.maps * ZONE.size ? table : null;
    });
  return {
    generation: 5,
    names: (kind) => store.texts(kind),
    async place(mapId) {
      const place = Number.isInteger(mapId) && mapId >= 0 ? (await zones())?.[mapId * ZONE.size + ZONE.place] : undefined;
      if (place === undefined || place === NOWHERE) return null;
      return (await store.texts('place'))?.[place] || null;
    },
  };
}
