import type { EngineMatch, RomInfo } from '@ss-link/core';
import { n3dsSystem } from '@ss-link/system-3ds';
import { games } from './game';
import type { GameVersion } from './versions';

export const ENGINE_ID = 'pokemon-gen6';

/**
 * Identificación en tres niveles (ADR 0008): huella exacta; mismo código completo (no verificada); mismo prefijo (otro
 * código, sin datos). Los mismos códigos en otra consola no son estos juegos.
 */
export function identifyGen6(rom: RomInfo, versions: readonly GameVersion[]): EngineMatch | null {
  if (rom.systemId !== n3dsSystem.id) return null;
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
