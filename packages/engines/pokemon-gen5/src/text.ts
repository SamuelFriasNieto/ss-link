// Los nombres del juego (movimientos, habilidades, objetos y sitios), sacados de los textos de la ROM (ADR 0042).
import type { RomReader } from '@ss-link/core';
import type { GameText } from '@ss-link/family-pokemon';
import { romStore } from './rom-files';
import { openZones } from './zones';

/** El sitio 0 es «－－－»: el mapa no tiene. */
const NOWHERE = 0;

export function gameText(rom: RomReader): GameText {
  const store = romStore(rom);
  const zones = () => store.once('zonas', () => openZones(store));
  return {
    generation: 5,
    names: (kind) => store.texts(kind),
    async place(mapId) {
      const place = (await zones())?.(mapId)?.place;
      if (place === undefined || place === NOWHERE) return null;
      return (await store.texts('place'))?.[place] || null;
    },
  };
}
