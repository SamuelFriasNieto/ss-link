// Los nombres del juego (movimientos, habilidades, objetos y sitios), sacados de los textos de la ROM (ADR 0042): salen
// como en la partida de cada uno, con sus abreviaturas y en su idioma.
import type { Game } from '../game';
import type { RomReader } from '@ss-link/core';
import { decodeMessages, type GameText, type NameKind } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { mapSections } from './places';

/** Dónde está cada lista: es del programa, y vale en todas sus regiones (comprobado en HG EU, SS ES y EN y Platino ES y EN). */
type TextData = Pick<Game, 'archives' | 'textFiles' | 'maps'>;

export function gameText(rom: RomReader, { archives, textFiles, maps }: TextData): GameText {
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
      const file = (await romFiles(rom)).open(archives.messages);
      const narc = file && (await openNarc(file));
      const bytes = await narc?.file(textFiles[kind]);
      return bytes ? decodeMessages(bytes) : null;
    });
  return {
    names: (kind) => list(kind),
    async place(mapId) {
      const sections = await once('sections', () => mapSections(rom, maps));
      const section = Number.isInteger(mapId) ? sections?.[mapId] : undefined;
      if (section === undefined) return null;
      return (await list('place'))?.[section] || null;
    },
  };
}
