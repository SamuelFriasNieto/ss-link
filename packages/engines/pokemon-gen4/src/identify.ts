import type { EngineMatch, RomInfo } from '@ss-link/core';
import type { GameVersion } from './versions';

export const ENGINE_ID = 'pokemon-gen4';

import { games } from './game';
export { games };

/**
 * Identificación en tres niveles (ADR 0008): huella exacta; mismo código completo (no verificada);
 * mismo prefijo (otra región o idioma, sin datos).
 */
export function identifyGen4(rom: RomInfo, versions: GameVersion[]): EngineMatch | null {
  const sha1 = rom.sha1.toLowerCase();
  const exact = versions.find((v) => v.sha1 === sha1);
  const code = exact?.gameCode ?? rom.header.gameCode;
  const game = games.find((g) => g.prefixes.some((prefix) => code.startsWith(prefix)));
  if (!game) return null;
  const ids = { engineId: ENGINE_ID, gameId: game.id };
  if (exact) return { ...ids, level: 'exact', versionId: exact.id, label: exact.label };
  const sameCode = versions.find((v) => v.gameCode === code);
  if (sameCode) return { ...ids, level: 'code', versionId: sameCode.id, label: `${sameCode.label} (no verificada)` };
  return { ...ids, level: 'prefix', versionId: null, label: `${game.name} (${code})` };
}
