import type { EngineMatch, RomInfo, RomReader } from '@ss-link/core';
import { gbaSystem } from '@ss-link/system-gba';
import { games } from './game';
import { ADDRESSES, type GameVersion } from './versions';

export const ENGINE_ID = 'pokemon-gen3';

/**
 * Identificación en tres niveles (ADR 0008): huella exacta; mismo código completo (no verificada, y `sameProgram` tiene que
 * confirmarla); mismo prefijo (otro código, sin datos). Los mismos códigos en otra consola no son estos juegos.
 */
export function identifyGen3(rom: RomInfo, versions: readonly GameVersion[]): EngineMatch | null {
  if (rom.systemId !== gbaSystem.id) return null;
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

/**
 * Si el programa de la ROM nombra las direcciones que leemos donde lo hace el de esa versión. Muchos hacks conservan el
 * código `BPEE` con la memoria en otro sitio. Sin datos de la versión no se lee nada, y no hay qué confirmar.
 */
export async function sameProgram(match: EngineMatch, rom: RomReader, versions: readonly GameVersion[]): Promise<boolean> {
  const version = versions.find((v) => v.id === match.versionId);
  if (!version) return true;
  const named = await Promise.all(
    ADDRESSES.map(async (a) => {
      const word = await rom.read(version.usedAt[a], 4);
      return word.length === 4 && new DataView(word.buffer, word.byteOffset, 4).getUint32(0, true) === version[a];
    }),
  );
  return named.every(Boolean);
}
