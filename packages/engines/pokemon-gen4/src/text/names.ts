// Los nombres del juego (movimientos, habilidades, objetos y sitios), sacados de los textos de la ROM (ADR 0042): salen
// como en la partida de cada uno, con sus abreviaturas y en su idioma.
import type { RomReader } from '@ss-link/core';
import { decodeMessages, type GameText, type NameKind } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { mapSections } from './places';

/** El paquete de textos del juego, en el mismo sitio en HeartGold EU (inglés) y SoulSilver ES y EN. */
const ARCHIVE = 'a/0/2/7';
/** Dónde está cada lista dentro del paquete. Iguales en las versiones comprobadas; si una cambia, pasa a sus datos. */
const FILES: Record<NameKind | 'place', number> = { move: 750, ability: 720, item: 222, place: 279 };

export function gameText(rom: RomReader): GameText {
  const known = new Map<NameKind | 'place' | 'sections', Promise<unknown>>();
  /** Lee una vez, y comparte la lectura en curso. Nunca rechaza (como SPRITES): un fallo es null y se reintenta. */
  const once = <T>(key: NameKind | 'place' | 'sections', load: () => Promise<T | null>): Promise<T | null> => {
    const before = known.get(key);
    if (before) return before as Promise<T | null>;
    const safe = load().catch(() => {
      known.delete(key);
      return null;
    });
    known.set(key, safe);
    return safe;
  };
  const list = (kind: NameKind | 'place') =>
    once(kind, async () => {
      const file = (await romFiles(rom)).open(ARCHIVE);
      const narc = file && (await openNarc(file));
      const bytes = await narc?.file(FILES[kind]);
      return bytes ? decodeMessages(bytes) : null;
    });
  return {
    names: (kind) => list(kind),
    async place(mapId) {
      const sections = await once('sections', () => mapSections(rom));
      const section = Number.isInteger(mapId) ? sections?.[mapId] : undefined;
      if (section === undefined) return null;
      return (await list('place'))?.[section] || null;
    },
  };
}
