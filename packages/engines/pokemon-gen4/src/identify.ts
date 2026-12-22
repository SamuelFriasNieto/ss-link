import type { EngineMatch, RomInfo } from '@ss-link/core';
import type { HgssVersion } from './versions';

export const ENGINE_ID = 'pokemon-gen4';

const covers = 'https://images.wikidexcdn.net/mwuploads/wikidex/';
export const games = [
  { id: 'soul-silver', name: 'Pokémon SoulSilver', prefixes: ['IPG'],
    coverUrl: covers + 'd/d0/latest/20241023140611/Pokémon_Edición_Plata_SoulSilver_carátula_ES.png' },
  { id: 'heart-gold', name: 'Pokémon HeartGold', prefixes: ['IPK'],
    coverUrl: covers + '1/17/latest/20241023140413/Pokémon_Edición_Oro_HeartGold_carátula_ES.png' },
];

/**
 * Identificación en tres niveles (ADR 0008): huella exacta; mismo código completo (no verificada);
 * mismo prefijo (otra región o idioma, sin datos).
 */
export function identifyHgss(rom: RomInfo, versions: HgssVersion[]): EngineMatch | null {
  const sha1 = rom.sha1.toLowerCase();
  const exact = versions.find((v) => v.sha1 === sha1);
  const code = exact?.gameCode ?? rom.header.gameCode;
  const game = games.find(g => g.prefixes.some(prefix => code.startsWith(prefix)));
  if (!game) return null;
  const ids = { engineId: ENGINE_ID, gameId: game.id };
  if (exact) return { ...ids, level: 'exact', versionId: exact.id, label: exact.label };
  const sameCode = versions.find((v) => v.gameCode === code);
  if (sameCode) return { ...ids, level: 'code', versionId: sameCode.id, label: `${sameCode.label} (no verificada)` };
  return { ...ids, level: 'prefix', versionId: null, label: `${game.name} (${code})` };
}
