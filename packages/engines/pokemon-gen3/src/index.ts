import { type EnginePlugin, MEMORY, ROM, SAVE_CHECK, unavailable, WIDE_VIEW } from '@ss-link/core';
import {
  BATTLE,
  DUO_BATTLE,
  EXP_SHARE,
  FRIEND_INTERACTION,
  GAME_TEXT,
  INSTANT_TEXT,
  LEARNSETS,
  LEVEL_CAP,
  MAP_ITEMS,
  ON_SCREEN,
  OVERWORLD,
  PARTY,
  PARTY_CARE,
  PLAYER_BATTLE,
  POKEDEX,
  POSITION,
  REMATCH,
  REPEL,
  SPRITES,
  STORY,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { gbaSystem } from '@ss-link/system-gba';
import { battleReader } from './battle';
import { Cartridge } from './cartridge';
import { games } from './game';
import { Duel } from './duo-battle/duel';
import { GameExp } from './exp/exp';
import { ENGINE_ID, identifyGen3, sameProgram } from './identify';
import { GameInstantText } from './instant-text';
import { mapItems } from './items/map-items';
import { learnsetReader } from './learnsets';
import { partyReader, pokedex, positionReader } from './readers';
import { GameCode } from './overworld/code';
import { createOverworld } from './overworld/overworld';
import { partyCare } from './party-care';
import { GameRematch } from './rematch/rematch';
import { gameRepel } from './repel';
import { saveCheck } from './save-check';
import { spriteReader } from './sprites';
import { createStory } from './story/story';
import { gameText } from './text';
import { texts } from './texts';
import { loadVersions } from './versions';
import { wildEncounters } from './wild/wild-encounters';

export { identifyGen3 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** Lo que aún no hace este motor (#492). */
const NOT_YET = [PLAYER_BATTLE];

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
    // Los amigos y la cura piden las cosas al juego por el mismo buzón.
    const code = 'version' in game ? new GameCode(game.memory, game.region, game.version) : null;
    const exp = 'version' in game ? new GameExp(game) : game;
    const duel = !('version' in game) ? game : new Duel(game, { code: code!, asked: (exp as GameExp).asked });
    const shared = duel instanceof Duel ? () => duel.sharing() : () => null;
    const overworld = 'version' in game ? createOverworld(game, code!) : game;
    const file = ctx.ports.get(ROM);
    const rom = !version ? unavailable(t.cannotRead) : file ? new Cartridge(file, version) : unavailable(t.noRom);
    const provided = [
      ctx.capabilities.provide(SAVE_CHECK, saveCheck, 'engine'),
      ctx.capabilities.provide(PARTY, 'version' in game ? partyReader(game, shared) : game, 'engine'),
      ctx.capabilities.provide(POSITION, 'version' in game ? positionReader(game) : game, 'engine'),
      ctx.capabilities.provide(POKEDEX, 'version' in game ? pokedex(game) : game, 'engine'),
      ctx.capabilities.provide(BATTLE, 'version' in game ? battleReader(game, rom instanceof Cartridge ? rom : null, shared) : game, 'engine'),
      ctx.capabilities.provide(OVERWORLD, overworld, 'engine'),
      ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'),
      ctx.capabilities.provide(FRIEND_INTERACTION, 'talk' in overworld ? overworld.talk : overworld, 'engine'),
      ctx.capabilities.provide(PARTY_CARE, 'version' in game ? partyCare(game, code!, rom instanceof Cartridge ? rom : null) : game, 'engine'),
      ctx.capabilities.provide(REPEL, 'version' in game ? gameRepel(game, ctx.locale) : game, 'engine'),
      ctx.capabilities.provide(GAME_TEXT, rom instanceof Cartridge ? gameText(rom) : rom, 'engine'),
      ctx.capabilities.provide(SPRITES, rom instanceof Cartridge ? spriteReader(rom) : rom, 'engine'),
      ctx.capabilities.provide(LEARNSETS, rom instanceof Cartridge ? learnsetReader(rom) : rom, 'engine'),
      ctx.capabilities.provide(WILD_ENCOUNTERS, !('version' in game) ? game : rom instanceof Cartridge ? wildEncounters(game, rom) : rom, 'engine'),
      ctx.capabilities.provide(STORY, 'version' in game ? createStory(game, ctx.ports) : game, 'engine'),
      ctx.capabilities.provide(REMATCH, 'version' in game ? new GameRematch(game) : game, 'engine'),
      ctx.capabilities.provide(EXP_SHARE, exp, 'engine'),
      ctx.capabilities.provide(LEVEL_CAP, exp, 'engine'),
      ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
      ctx.capabilities.provide(INSTANT_TEXT, 'version' in game ? new GameInstantText(game) : game, 'engine'),
      ctx.capabilities.provide(WIDE_VIEW, unavailable(t.noWideView), 'engine'),
      ctx.capabilities.provide(MAP_ITEMS, !('version' in game) ? game : rom instanceof Cartridge ? mapItems(game, rom) : rom, 'engine'),
      ...NOT_YET.map((key) => ctx.capabilities.provide<unknown>(key, unavailable(t.notYet), 'engine')),
    ];
    return {
      dispose: () => {
        if (duel instanceof Duel) duel.dispose();
        provided.forEach((p) => p.dispose());
      },
    };
  },
};
