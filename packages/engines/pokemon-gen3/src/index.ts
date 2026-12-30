import { type EnginePlugin, MEMORY, unavailable, WIDE_VIEW } from '@ss-link/core';
import {
  BATTLE, DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, GAME_TEXT, INSTANT_TEXT, LEARNSETS, LEVEL_CAP, MAP_ITEMS, ON_SCREEN, OVERWORLD, PARTY, PARTY_CARE,
  PLAYER_BATTLE, POKEDEX, POSITION, REMATCH, REPEL, SPRITES, STORY, WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { gbaSystem } from '@ss-link/system-gba';
import { games } from './game';
import { ENGINE_ID, identifyGen3, sameProgram } from './identify';
import { partyReader, pokedex, positionReader } from './readers';
import { texts } from './texts';
import { loadVersions } from './versions';

export { identifyGen3 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** Lo que aún no hace este motor (#486 a #492). */
const NOT_YET = [
  BATTLE, DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, GAME_TEXT, INSTANT_TEXT, LEARNSETS, LEVEL_CAP, MAP_ITEMS, ON_SCREEN, OVERWORLD, PARTY_CARE,
  PLAYER_BATTLE, REMATCH, REPEL, SPRITES, STORY, WIDE_VIEW, WILD_ENCOUNTERS,
];

/** Motor Pokémon (3.ª generación): Esmeralda. Solo lee. */
export const gen3Engine: EnginePlugin = {
  kind: 'engine',
  games,
  id: ENGINE_ID,
  name: 'Pokémon (3.ª generación)',
  systemId: gbaSystem.id,
  familyId: 'pokemon',
  identify: (rom) => identifyGen3(rom, versions),
  confirm: (match, rom) => sameProgram(match, rom, versions),
  activate(ctx, match) {
    const t = texts[ctx.locale];
    const version = versions.find((v) => v.id === match.versionId);
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    const game = !version ? unavailable(t.cannotRead) : memory && region !== undefined ? { memory, region, version, texts: t } : unavailable(t.noMemory);
    const provided = [
      ctx.capabilities.provide(PARTY, 'version' in game ? partyReader(game) : game, 'engine'),
      ctx.capabilities.provide(POSITION, 'version' in game ? positionReader(game) : game, 'engine'),
      ctx.capabilities.provide(POKEDEX, 'version' in game ? pokedex(game) : game, 'engine'),
      ...NOT_YET.map((key) => ctx.capabilities.provide<unknown>(key, unavailable(t.notYet), 'engine')),
    ];
    return { dispose: () => provided.forEach((p) => p.dispose()) };
  },
};
