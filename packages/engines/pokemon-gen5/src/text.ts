// Los nombres del juego (movimientos, habilidades, objetos y sitios), sacados de los textos de la ROM (ADR 0042).
import type { RomReader } from '@ss-link/core';
import { decodeMessages5, type GameText } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { program } from './game';

/** La tabla de zonas, un registro por mapa: aquí solo hace falta en qué byte está su sitio. */
const ZONE = { size: 0x30, place: 0x1a };
/** El sitio 0 es «－－－»: el mapa no tiene. */
const NOWHERE = 0;

type List = keyof typeof program.texts;

export function gameText(rom: RomReader): GameText {
  const known = new Map<string, Promise<unknown>>();
  /** Lee una vez, y comparte la lectura en curso. Nunca rechaza: un fallo de lectura es null y se reintenta. */
  const once = <T>(key: string, load: () => Promise<T | null>): Promise<T | null> => {
    const before = known.get(key);
    if (before) return before as Promise<T | null>;
    const safe = load().catch(() => {
      known.delete(key);
      return null;
    });
    known.set(key, safe);
    return safe;
  };
  const read = async (archive: string, file: number) => {
    const narc = (await romFiles(rom)).open(archive);
    return (narc && (await (await openNarc(narc))?.file(file))) ?? null;
  };
  /**
   * Otro idioma podría llevar cada lista en otro archivo: con otro número de textos, no es la que se busca. No lo descarta
   * todo: las descripciones tienen los mismos que los nombres.
   */
  const list = (name: List) =>
    once(name, async () => {
      const { file, count } = program.texts[name];
      const bytes = await read(program.archives.messages, file);
      const texts = bytes && decodeMessages5(bytes);
      return texts?.length === count ? texts : null;
    });
  const zones = () =>
    once('zones', async () => {
      const table = await read(program.archives.zones, 0);
      return table?.length === program.maps * ZONE.size ? table : null;
    });
  return {
    generation: 5,
    names: (kind) => list(kind),
    async place(mapId) {
      const place = Number.isInteger(mapId) && mapId >= 0 ? (await zones())?.[mapId * ZONE.size + ZONE.place] : undefined;
      if (place === undefined || place === NOWHERE) return null;
      return (await list('place'))?.[place] || null;
    },
  };
}
