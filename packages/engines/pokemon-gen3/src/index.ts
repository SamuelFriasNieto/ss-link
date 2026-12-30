import { type EnginePlugin, MEMORY, ROM, unavailable, WIDE_VIEW } from '@ss-link/core';
import {
  BATTLE, DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, GAME_TEXT, INSTANT_TEXT, LEARNSETS, LEVEL_CAP, MAP_ITEMS, ON_SCREEN, OVERWORLD, PARTY, PARTY_CARE,
  PLAYER_BATTLE, POKEDEX, POSITION, REMATCH, REPEL, SPRITES, STORY, WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { gbaSystem } from '@ss-link/system-gba';
import { battleReader } from './battle';
import { Cartridge } from './cartridge';
import { games } from './game';
import { ENGINE_ID, identifyGen3, sameProgram } from './identify';
import { GameInstantText } from './instant-text';
import { mapItems } from './items/map-items';
import { learnsetReader } from './learnsets';
import { partyReader, pokedex, positionReader } from './readers';
import { createOverworld } from './overworld/overworld';
import { spriteReader } from './sprites';
import { gameText } from './text';
import { texts } from './texts';
import { loadVersions } from './versions';
import { wildEncounters } from './wild/wild-encounters';

export { identifyGen3 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** Lo que aún no hace este motor (#488 y #490 a #492). */
const NOT_YET = [
  DUO_BATTLE, EXP_SHARE, LEVEL_CAP, PARTY_CARE, PLAYER_BATTLE,
  REMATCH, REPEL, STORY,
];

/** Motor Pokémon (3.ª generación): Esmeralda. */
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
    const overworld = 'version' in game ? createOverworld(game) : game;
    const file = ctx.ports.get(ROM);
    const rom = !version ? unavailable(t.cannotRead) : file ? new Cartridge(file, version) : unavailable(t.noRom);
    const provided = [
      ctx.capabilities.provide(PARTY, 'version' in game ? partyReader(game) : game, 'engine'),
      ctx.capabilities.provide(POSITION, 'version' in game ? positionReader(game) : game, 'engine'),
      ctx.capabilities.provide(POKEDEX, 'version' in game ? pokedex(game) : game, 'engine'),
      ctx.capabilities.provide(BATTLE, 'version' in game ? battleReader(game, rom instanceof Cartridge ? rom : null) : game, 'engine'),
      ctx.capabilities.provide(OVERWORLD, overworld, 'engine'),
      ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'),
      ctx.capabilities.provide(FRIEND_INTERACTION, 'talk' in overworld ? overworld.talk : overworld, 'engine'),
      ctx.capabilities.provide(GAME_TEXT, rom instanceof Cartridge ? gameText(rom) : rom, 'engine'),
      ctx.capabilities.provide(SPRITES, rom instanceof Cartridge ? spriteReader(rom) : rom, 'engine'),
      ctx.capabilities.provide(LEARNSETS, rom instanceof Cartridge ? learnsetReader(rom) : rom, 'engine'),
      ctx.capabilities.provide(WILD_ENCOUNTERS, !('version' in game) ? game : rom instanceof Cartridge ? wildEncounters(game, rom) : rom, 'engine'),
      ctx.capabilities.provide(INSTANT_TEXT, 'version' in game ? new GameInstantText(game) : game, 'engine'),
      ctx.capabilities.provide(WIDE_VIEW, unavailable(t.noWideView), 'engine'),
      ctx.capabilities.provide(MAP_ITEMS, !('version' in game) ? game : rom instanceof Cartridge ? mapItems(game, rom) : rom, 'engine'),
      ...NOT_YET.map((key) => ctx.capabilities.provide<unknown>(key, unavailable(t.notYet), 'engine')),
    ];
    return { dispose: () => provided.forEach((p) => p.dispose()) };
  },
};
