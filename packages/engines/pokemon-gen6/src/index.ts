import {
  EMULATOR,
  type EnginePlugin,
  isUnavailable,
  MEMORY,
  ROM,
  SAVE_CHECK,
  SAVE_REPAIR,
  STATE_LOCK,
  unavailable,
  type Unavailable,
  WIDE_VIEW,
} from '@ss-link/core';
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
  TRADE,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { battleReader } from './battle';
import { Duel } from './duo-battle/duel';
import { battleRule, loadTrainers } from './duo-battle/trainers';
import { GameExp } from './exp/exp';
import { games } from './game';
import { ENGINE_ID, identifyGen6 } from './identify';
import { mapItems } from './items/map-items';
import { instantText } from './instant-text';
import { learnsets } from './learnsets';
import { gameLanguage } from './language';
import { createOverworld, type MapSupport, readMapSupport } from './overworld/overworld';
import { readField } from './overworld/field';
import { partyCare } from './party-care';
import { programOf } from './programs';
import { type Game, partyReader, pokedex, positionReader, readLanguage, started, whereIs } from './readers';
import { GameRematch } from './rematch/rematch';
import { gameRepel } from './repel';
import { hasBlocks } from './save-file';
import { repairSave, stuckWatch } from './save-repair';
import { spriteReader } from './sprites';
import { createStory } from './story/story';
import { gameText } from './text';
import { texts } from './texts';
import { tradeRules } from './trade/rules';
import { gameTrade } from './trade/trade';
import { loadVersions } from './versions';
import { wildEncounters } from './wild/wild-encounters';

export { identifyGen6 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** Motor Pokémon (6.ª generación): X e Y, y Rubí Omega y Zafiro Alfa, que por ahora tienen menos. Cambian el juego los amigos en el mapa y, si se piden, los combates y la historia en pareja, la cura, el repelente, el texto instantáneo, la revancha, los intercambios (solo en X e Y), el reparto de la experiencia y el tope de nivel. */
export const gen6Engine: EnginePlugin = {
  kind: 'engine',
  games,
  id: ENGINE_ID,
  name: 'Pokémon (6.ª generación)',
  systemId: '3ds',
  familyId: 'pokemon',
  identify: (rom) => identifyGen6(rom, versions),
  activate(ctx, match) {
    const t = texts[ctx.locale];
    const version = versions.find((v) => v.id === match.versionId);
    const data = programOf(match.gameId);
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    // El equipo tampoco se busca por su contenido, como en DS: la memoria no se puede recorrer entera.
    const game: Game | Unavailable = !version
      ? unavailable(t.cannotRead)
      : memory && region !== undefined
        ? { memory, region, version, texts: t }
        : unavailable(t.noMemory);
    /** El juego, para lo que de momento solo se sabe hacer en X e Y. */
    const xy = data.programId === 'xy' ? game : unavailable(t.notHere);
    const rom = ctx.ports.get(ROM) ?? unavailable(t.noRom);
    const language = gameLanguage(() => ('version' in game ? readLanguage(game) : null), ctx.events);
    const watch = stuckWatch(() => ('version' in xy ? whereIs(xy) : null));
    let map: MapSupport | null | undefined;
    if (!('unavailable' in rom)) void readMapSupport(rom, data.archives).then((read) => (map = read));
    const overworld = 'unavailable' in rom ? rom : 'version' in game ? createOverworld(game, () => map) : game;
    const battle = 'version' in game ? battleReader(game) : game;
    const fighting = () => !isUnavailable(battle) && !isUnavailable(battle.read());
    const exp = 'version' in game ? new GameExp(game) : game;
    const end = () => map && map.block;
    const field = () => ('version' in game && typeof started(game) === 'number' ? readField(game) : null);
    const repel = 'unavailable' in rom ? rom : 'version' in game ? gameRepel(game, ctx.locale, rom) : game;
    const moves = 'unavailable' in rom ? rom : learnsets(rom, data.archives, language);
    const duel =
      'unavailable' in rom
        ? rom
        : 'version' in game
          ? new Duel(game, {
              end,
              field,
              trainers: () => loadTrainers(rom, data.archives),
              cap: () => ('cap' in exp ? exp.cap() : null),
              learns: (species, form) => ('of' in moves ? moves.of(species, form) : Promise.resolve(null)),
              noWild: () => 'blocksAll' in repel && repel.blocksAll(),
            })
          : game;
    const rematch =
      'unavailable' in rom ? rom : 'version' in game ? new GameRematch(game, { end, field, rule: battleRule(rom, data.archives), fighting }) : game;
    const trade =
      'unavailable' in rom
        ? rom
        : 'version' in xy
          ? gameTrade(xy, {
              end,
              field,
              rules: () => tradeRules(rom, data.archives),
              occupied: () => 'phase' in duel && duel.phase() !== 'idle',
            })
          : xy;
    const provided = [
      ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
      ctx.capabilities.provide(PLAYER_BATTLE, 'player' in duel ? duel.player : duel, 'engine'),
      ctx.capabilities.provide(EXP_SHARE, exp, 'engine'),
      ctx.capabilities.provide(LEVEL_CAP, exp, 'engine'),
      ctx.capabilities.provide(BATTLE, battle, 'engine'),
      ctx.capabilities.provide(FRIEND_INTERACTION, 'talk' in overworld ? overworld.talk : overworld, 'engine'),
      ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'),
      ctx.capabilities.provide(OVERWORLD, overworld, 'engine'),
      ctx.capabilities.provide(PARTY, 'version' in game ? partyReader(game) : game, 'engine'),
      ctx.capabilities.provide(POKEDEX, 'version' in game ? pokedex(game) : game, 'engine'),
      ctx.capabilities.provide(POSITION, 'version' in game ? positionReader(game) : game, 'engine'),
      ctx.capabilities.provide(GAME_TEXT, 'unavailable' in rom ? rom : 'version' in game ? gameText(rom, data.archives, language) : game, 'engine'),
      ctx.capabilities.provide(LEARNSETS, moves, 'engine'),
      ctx.capabilities.provide(WILD_ENCOUNTERS, 'unavailable' in rom ? rom : 'version' in game ? wildEncounters(game, rom) : game, 'engine'),
      ctx.capabilities.provide(MAP_ITEMS, 'unavailable' in rom ? rom : 'version' in game ? mapItems(game, rom) : game, 'engine'),
      ctx.capabilities.provide(SPRITES, 'unavailable' in rom ? rom : spriteReader(rom, data), 'engine'),
      ctx.capabilities.provide(SAVE_CHECK, { accepts: (save) => hasBlocks(save, [data.saveFile.place, data.saveFile.characters], data.saveFile) }, 'engine'),
      // En Rubí Omega y Zafiro Alfa no hace falta: el fallo es de las calles de Luminalia, y allí nadie va sobre raíles.
      ctx.capabilities.provide(SAVE_REPAIR, 'version' in xy ? { about: t.lumioseStuck, stuck: watch.stuck, repair: repairSave } : xy, 'engine'),
      ctx.capabilities.provide(PARTY_CARE, 'unavailable' in rom ? rom : 'version' in game ? partyCare(game, () => map, rom, fighting) : game, 'engine'),
      ctx.capabilities.provide(REPEL, repel, 'engine'),
      ctx.capabilities.provide(INSTANT_TEXT, 'unavailable' in rom ? rom : 'version' in game ? instantText(game, end) : game, 'engine'),
      ctx.capabilities.provide(REMATCH, rematch, 'engine'),
      ctx.capabilities.provide(TRADE, trade, 'engine'),
      ...('locked' in trade ? [ctx.capabilities.provide(STATE_LOCK, trade, 'engine')] : []),
      ctx.capabilities.provide(STORY, 'version' in game ? createStory(game, () => ctx.ports.get(EMULATOR)?.saveRam() ?? null) : game, 'engine'),
      // Su pantalla ya es de 5:3: en 16:9 solo se vería un 7 % más a lo ancho (ADR 0064).
      ctx.capabilities.provide(WIDE_VIEW, unavailable(t.alreadyWide), 'engine'),
      ctx.events.on('frame', watch.look),
      language,
    ];
    return {
      dispose: () => {
        // Que el jugador no se quede parado.
        if ('talk' in overworld) overworld.talk.cancel();
        if ('update' in rematch) rematch.update(false);
        provided.forEach((p) => p.dispose());
      },
    };
  },
};
