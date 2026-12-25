import type { EngineMatch, RomInfo } from '@ss-link/core';
import { games } from './game';
import type { GameVersion } from './versions';

export const ENGINE_ID = 'pokemon-gen5';

/**
 * Identificación en tres niveles (ADR 0008): huella exacta; mismo código completo (no verificada); mismo prefijo (otra
 * región o idioma, sin datos).
 */
export function identifyGen5(rom: RomInfo, versions: readonly GameVersion[]): EngineMatch | null {
  const exact = versions.find((v) => v.sha1 === rom.sha1.toLowerCase());
  const code = exact?.gameCode ?? rom.header.gameCode;
  const game = games.find((g) => g.prefixes.some((p) => code.startsWith(p)));
  if (!game) return null;
  const ids = { engineId: ENGINE_ID, gameId: game.id };
  if (exact) return { ...ids, level: 'exact', versionId: exact.id, label: exact.label };
  const sameCode = versions.find((v) => v.gameCode === code);
  if (sameCode) return { ...ids, level: 'code', versionId: sameCode.id, label: `${sameCode.label} (no verificada)` };
  return { ...ids, level: 'prefix', versionId: null, label: `${game.name} (${code})` };
}
