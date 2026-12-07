import { type Disposable, type EnginePlugin, unavailable } from '@ss-link/core';
import { PARTY, POSITION } from '@ss-link/family-pokemon';
import { partyReader, positionReader } from './capabilities';
import { ENGINE_ID, identifyHgss } from './identify';
import { loadVersions } from './versions';

export { identifyHgss } from './identify';
export { loadVersions, type HgssVersion } from './versions';

const versions = loadVersions();

/** Motor Pokémon HeartGold/SoulSilver: el mismo código para todas sus versiones (ADR 0008). */
export const hgssEngine: EnginePlugin = {
  kind: 'engine',
  id: ENGINE_ID,
  name: 'Pokémon HeartGold/SoulSilver',
  systemId: 'nds',
  familyId: 'pokemon',
  identify: (rom) => identifyHgss(rom, versions),
  activate(ctx, match) {
    const version = versions.find((v) => v.id === match.versionId);
    const provided: Disposable[] = [];
    if (version) {
      provided.push(ctx.capabilities.provide(PARTY, partyReader(ctx, version), 'engine'));
      provided.push(ctx.capabilities.provide(POSITION, positionReader(ctx, version), 'engine'));
    } else {
      // Sin datos de esta versión: el equipo lo busca la familia; la posición no está disponible.
      const reason = `No hay datos para esta versión (${ctx.rom.header.gameCode})`;
      provided.push(ctx.capabilities.provide(PARTY, unavailable(reason), 'engine'));
      provided.push(ctx.capabilities.provide(POSITION, unavailable(reason), 'engine'));
    }
    return { dispose: () => provided.forEach((d) => d.dispose()) };
  },
};
