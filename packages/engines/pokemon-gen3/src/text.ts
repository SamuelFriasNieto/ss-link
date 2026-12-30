// Los nombres del juego y los sitios de los mapas, de la ROM (ADR 0042).
import type { GameText, NameKind } from '@ss-link/family-pokemon';
import type { Cartridge } from './cartridge';
import { cartridge as header } from './game';

/** Los objetos que no existen. */
const UNUSED = /^\?+$/;
/** En el juego, Cacofonía, que no la tiene nadie. La siguiente, Bucle Aire, es esta en la app. */
const CACOPHONY = 76;

/** De los nombres del juego a los de la app. */
const TO_APP: Record<NameKind, (names: string[]) => string[]> = {
  move: (names) => names,
  ability: (names) => names.filter((_, i) => i !== CACOPHONY),
  item: (names) => names.map((name) => (UNUSED.test(name) ? '' : name)),
};

export function gameText(rom: Cartridge): GameText {
  const { map, place } = header;
  return {
    generation: 3,
    names: (kind) =>
      rom.once(`nombres ${kind}`, async () => {
        const names = await rom.names(header.names[kind]);
        return names && TO_APP[kind](names);
      }),
    place: (mapId) =>
      rom.once(`sitio ${mapId}`, async () => {
        const group = await rom.pointer((await rom.table('maps')) + (mapId >> 8) * 4);
        const headerOfMap = await rom.pointer(group + (mapId & 0xff) * 4);
        const section = (await rom.bytes(headerOfMap + map.section, 1)).getUint8(0);
        // Los ascensores y las salas de conexión no son de ningún sitio.
        if (section >= place.count) return null;
        return rom.text(await rom.pointer((await rom.table('places')) + section * place.row + place.name));
      }),
  };
}
