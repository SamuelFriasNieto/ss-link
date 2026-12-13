import { type Disposable, type EngineMatch, type EnginePlugin, MEMORY, ROM } from '@ss-link/core';
import { BATTLE, OVERWORLD, PARTY, POSITION, scanParty, SPRITES, STORY } from '@ss-link/family-pokemon';
import { battleReader, type BattleLocator, battleVia, searchBattle } from './battle';
import { partyReader, positionReader } from './capabilities';
import { ENGINE_ID, identifyHgss } from './identify';
import { watchField } from './overworld/field-watch';
import { createOverworld } from './overworld/overworld';
import { blockAt, searchBlock } from './save-block';
import { spriteReader } from './sprites/sprites';
import { createStory } from './story/story';
import { type HgssVersion, loadVersions, SAVE_LAYOUT } from './versions';

export { identifyHgss } from './identify';
export { loadVersions, type HgssVersion } from './versions';

const versions = loadVersions();

const searchLocator = (): BattleLocator => ({ locate: searchBattle(), source: 'scan' });

/**
 * El combate (ADR 0024): por el puntero de la versión si lo trae. Si la ROM solo coincide por código (no verificada) sus
 * punteros pueden no ser los suyos: se prueba el puntero y, si no vale, se busca la estructura.
 */
function battleLocators(version: HgssVersion, level: EngineMatch['level']): BattleLocator[] {
  if (version.battlePointer === null) return [searchLocator()];
  const byPointer: BattleLocator = { locate: battleVia(version.battlePointer), source: 'engine' };
  return level === 'exact' ? [byPointer] : [byPointer, searchLocator()];
}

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
    // El mapa no depende de los datos de la versión: encuentra solo lo que necesita (ADR 0028). Lo vigila uno solo, que
    // comparten los amigos del mapa y la historia (ADR 0030).
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    const watch = memory && region !== undefined ? watchField(memory, region) : null;
    const provided: Disposable[] = [ctx.capabilities.provide(OVERWORLD, createOverworld(ctx, watch ?? undefined), 'engine')];
    // Los sprites tampoco: están en el mismo sitio de la ROM en todas (ADR 0035).
    const romFile = ctx.ports.get(ROM);
    if (romFile) provided.push(ctx.capabilities.provide(SPRITES, spriteReader(romFile), 'engine'));
    if (version) {
      const locate = blockAt(version.saveBlockPointer);
      provided.push(ctx.capabilities.provide(STORY, createStory(ctx, locate, version.saveBlock, watch), 'engine'));
      const party = partyReader(ctx, locate, version.saveBlock);
      provided.push(ctx.capabilities.provide(PARTY, party, 'engine'));
      provided.push(ctx.capabilities.provide(POSITION, positionReader(ctx, locate, version.saveBlock), 'engine'));
      provided.push(ctx.capabilities.provide(BATTLE, battleReader(ctx, party, battleLocators(version, match.level)), 'engine'));
    } else {
      // Sin datos de esta versión (otro idioma o región): se busca el bloque de la partida (ADR 0018). Si no aparece, el
      // equipo se busca como en cualquier otro juego de la familia.
      const locate = searchBlock(SAVE_LAYOUT);
      provided.push(ctx.capabilities.provide(STORY, createStory(ctx, locate, SAVE_LAYOUT, watch), 'engine'));
      const party = partyReader(ctx, locate, SAVE_LAYOUT, scanParty(ctx));
      provided.push(ctx.capabilities.provide(PARTY, party, 'engine'));
      provided.push(ctx.capabilities.provide(POSITION, positionReader(ctx, locate, SAVE_LAYOUT), 'engine'));
      provided.push(ctx.capabilities.provide(BATTLE, battleReader(ctx, party, [searchLocator()]), 'engine'));
    }
    return { dispose: () => provided.forEach((d) => d.dispose()) };
  },
};
