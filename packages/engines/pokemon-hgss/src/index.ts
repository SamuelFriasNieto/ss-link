import type { Disposable, EnginePlugin } from '@ss-link/core';
import { PARTY, POSITION, scanParty } from '@ss-link/family-pokemon';
import { partyOr, partyReader, positionReader } from './capabilities';
import { ENGINE_ID, identifyHgss } from './identify';
import { blockAt, searchBlock } from './save-block';
import { loadVersions, SAVE_LAYOUT } from './versions';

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
      const locate = blockAt(version.saveBlockPointer);
      provided.push(ctx.capabilities.provide(PARTY, partyReader(ctx, locate, version.saveBlock), 'engine'));
      provided.push(ctx.capabilities.provide(POSITION, positionReader(ctx, locate, version.saveBlock), 'engine'));
    } else {
      // Sin datos de esta versión (otro idioma o región): se busca el bloque de la partida (ADR 0018). Si no aparece, el
      // equipo se busca como en cualquier otro juego de la familia.
      const locate = searchBlock(SAVE_LAYOUT);
      provided.push(ctx.capabilities.provide(PARTY, partyOr(partyReader(ctx, locate, SAVE_LAYOUT), scanParty(ctx)), 'engine'));
      provided.push(ctx.capabilities.provide(POSITION, positionReader(ctx, locate, SAVE_LAYOUT), 'engine'));
    }
    return { dispose: () => provided.forEach((d) => d.dispose()) };
  },
};
