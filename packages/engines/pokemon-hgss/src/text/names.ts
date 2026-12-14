// Los nombres del juego (movimientos, habilidades, objetos), sacados de los textos de la ROM (ADR 0042): salen como en la
// partida de cada uno, con sus abreviaturas y en su idioma.
import type { RomReader } from '@ss-link/core';
import { decodeMessages, type GameText, type NameKind } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';

/** El paquete de textos del juego, en el mismo sitio en HeartGold EU (inglés) y SoulSilver ES. */
const ARCHIVE = 'a/0/2/7';
/** Dónde está cada lista dentro del paquete. Iguales en las versiones comprobadas; si una cambia, pasa a sus datos. */
const FILES: Record<NameKind, number> = { move: 750, ability: 720, item: 222 };

export function gameText(rom: RomReader): GameText {
  const known = new Map<NameKind, Promise<readonly string[] | null>>();
  const load = async (kind: NameKind) => {
    const file = (await romFiles(rom)).open(ARCHIVE);
    const narc = file && (await openNarc(file));
    const bytes = await narc?.file(FILES[kind]);
    return bytes ? decodeMessages(bytes) : null;
  };
  return {
    names(kind) {
      const before = known.get(kind);
      if (before) return before;
      const value = load(kind);
      // Nunca rechaza (como SPRITES): un fallo de lectura es null, y no se recuerda para reintentar.
      const safe = value.catch(() => {
        known.delete(kind);
        return null;
      });
      known.set(kind, safe);
      return safe;
    },
  };
}
