import type { EngineMatch, RomInfo } from '@ss-link/core';
import type { HgssVersion } from './versions';

export const ENGINE_ID = 'pokemon-hgss';

const PREFIXES: Record<string, string> = { IPG: 'Pokémon SoulSilver', IPK: 'Pokémon HeartGold' };

/**
 * Identificación en tres niveles (ADR 0008): huella exacta; mismo código completo (no verificada);
 * mismo prefijo (otra región o idioma, sin datos).
 */
export function identifyHgss(rom: RomInfo, versions: HgssVersion[]): EngineMatch | null {
  const sha1 = rom.sha1.toLowerCase();
  const exact = versions.find((v) => v.sha1 === sha1);
  if (exact) return { engineId: ENGINE_ID, level: 'exact', versionId: exact.id, label: exact.label };

  const sameCode = versions.find((v) => v.gameCode === rom.header.gameCode);
  if (sameCode) return { engineId: ENGINE_ID, level: 'code', versionId: sameCode.id, label: `${sameCode.label} (no verificada)` };

  const name = PREFIXES[rom.header.gameCode.slice(0, 3)];
  if (name) return { engineId: ENGINE_ID, level: 'prefix', versionId: null, label: `${name} (${rom.header.gameCode})` };
  return null;
}
