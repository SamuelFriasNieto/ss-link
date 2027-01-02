import { type EnginePlugin, MEMORY, ROM, SAVE_CHECK, type SessionContext, STATE_LOCK, unavailable, WIDE_VIEW } from '@ss-link/core';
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
  type PartyReader,
  PLAYER_BATTLE,
  POKEDEX,
  POSITION,
  REMATCH,
  REPEL,
  scanParty,
  SPRITES,
  STORY,
  TRADE,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { openArm9, openOverlay } from '@ss-link/system-nds';
import { battleReader } from './battle';
import { Duel } from './duo-battle/duel';
import { romDuelData } from './duo-battle/rom-data';
import { GameExp } from './exp/exp';
import { games, program } from './game';
import { ENGINE_ID, identifyGen5 } from './identify';
import { GameInstantText } from './instant-text';
import { mapItems } from './items/map-items';
import { learnsetReader } from './learnsets';
import { createOverworld } from './overworld/overworld';
import { partyCare } from './party-care';
import { badgesReader, memoryReader, partyReader, pokedexReader, positionReader, saveIn } from './readers';
import { GameRematch } from './rematch/rematch';
import { romOrders } from './rematch/rom-orders';
import { gameRepel } from './repel';
import { spriteReader } from './sprites';
import { lastCopy } from './story/cartridge';
import { createStory } from './story/story';
import { gameText } from './text';
import { loadVersions, type VersionData } from './versions';
import { searchData } from './versions/search';
import { wideView } from './wide-view';
import { outdoorMaps } from './zones';
import { wildEncounters } from './wild/wild-encounters';
import { texts } from './texts';
import { tradeRules } from './trade/rules';
import { gameTrade } from './trade/trade';

export { identifyGen5 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** El equipo. Mientras no se sepa dónde está, o si no se llega a saber, se busca por su contenido. */
function partyOf(ctx: SessionContext, version: VersionData | undefined): PartyReader {
  const scan = scanParty(ctx);
  const known = version && partyReader(ctx, version);
  return { read: () => (known && version.savePointer ? known : scan).read() };
}

/** Motor Pokémon (5.ª generación): Blanco y Negro. Cambian el juego los amigos en el mapa y, si se piden, la historia compartida, la cura, el repelente, la panorámica, el texto instantáneo, el reparto de la experiencia y el tope de nivel. */
export const gen5Engine: EnginePlugin = {
  kind: 'engine',
  games,
  id: ENGINE_ID,
  name: 'Pokémon (5.ª generación)',
  systemId: 'nds',
  familyId: 'pokemon',
  identify: (rom) => identifyGen5(rom, versions),
  activate(ctx, match) {
    const t = texts[ctx.locale];
    const romFile = ctx.ports.get(ROM);
    // Sin datos de la versión (otro idioma), las direcciones se buscan en su ROM (ADR 0018). Sin la ROM no se sabe dónde está nada.
    const version: VersionData | undefined = versions.find((v) => v.id === match.versionId) ?? (romFile && searchData(romFile, match.gameId));
    const unknown = unavailable(t.cannotRead);
    const noRom = unavailable(t.noRom);
    const overworld = version ? createOverworld(ctx, version, romFile ? outdoorMaps(romFile) : () => false) : unknown;
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    const game = memory && region !== undefined ? { memory, region } : null;
    const noGame = unavailable(t.cannotWriteMemory);
    // El reparto y el tope cambian la misma cuenta del juego: son la misma pieza.
    const exp = !version
      ? unknown
      : !romFile
        ? noRom
        : game
          ? new GameExp({
              ...game,
              texts: t,
              battleCode: () => openOverlay(romFile, program.battleOverlay),
              badges: badgesReader(game, version),
              unknown: () => version.missing ?? false,
            })
          : noGame;
    const live = 'live' in overworld ? overworld.live : null;
    const save = game && version ? () => saveIn(memoryReader(game.memory, game.region).u32, version) : () => null;
    const repel = !version ? unknown : game && live ? gameRepel(ctx.locale, game, version, live, romFile) : noGame;
    const noWild = () => 'blocksAll' in repel && repel.blocksAll();
    const duel = !version
      ? unknown
      : !romFile
        ? noRom
        : !game || !live || !(exp instanceof GameExp)
          ? noGame
          : new Duel({
              ...game,
              texts: t,
              get gamePointer() {
                return version.gamePointer;
              },
              badges: badgesReader(game, version),
              field: live.field,
              save,
              exp,
              noWild,
              ...romDuelData(romFile, version),
            });
    // Los intercambios (ADR 0082): los hace el juego, y mientras tanto no se puede volver a un estado.
    const trade =
      version && romFile && game && live && duel instanceof Duel
        ? gameTrade({
            ...game,
            texts: t,
            field: live.field,
            caller: live.caller,
            save() {
              const at = save();
              return at === null ? null : { party: at + program.save.party, profile: at + program.story.profile.name };
            },
            async code() {
              const [fixed, overlay] = await Promise.all([openArm9(romFile), openOverlay(romFile, program.tradeOverlay)]);
              return fixed && overlay && { fixed, overlay };
            },
            rules: () => tradeRules(romFile),
            occupied: () => duel.phase() !== 'idle',
          })
        : null;
    const provided = [
      ctx.capabilities.provide(SAVE_CHECK, { accepts: (save) => lastCopy(save) !== null }, 'engine'),
      ctx.capabilities.provide(OVERWORLD, overworld, 'engine'),
      ctx.capabilities.provide(FRIEND_INTERACTION, 'talk' in overworld ? overworld.talk : overworld, 'engine'),
      ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'),
      ctx.capabilities.provide(PARTY, partyOf(ctx, version), 'engine'),
      ctx.capabilities.provide(POSITION, version ? positionReader(ctx, version) : unknown, 'engine'),
      ctx.capabilities.provide(POKEDEX, version ? pokedexReader(ctx, version) : unknown, 'engine'),
      ctx.capabilities.provide(BATTLE, version ? battleReader(ctx, version) : unknown, 'engine'),
      // Curar lo hace el juego (ADR 0063), por el mismo camino que los amigos. El repelente (ADR 0065) solo cambia datos.
      ctx.capabilities.provide(PARTY_CARE, !version ? unknown : game && live ? partyCare(ctx, game, version, live, romFile) : noGame, 'engine'),
      ctx.capabilities.provide(REPEL, repel, 'engine'),
      // La revancha contra un vencido (ADR 0071): lleva su guion a uno nuestro en la memoria libre, solo mientras se pide.
      ctx.capabilities.provide(
        REMATCH,
        !version
          ? unknown
          : !romFile
            ? noRom
            : game && live
              ? new GameRematch({ ...game, gameId: version.gameId, field: live.field, save, orders: romOrders(romFile, version), texts: t })
              : noGame,
        'engine',
      ),
      // La historia compartida (ADR 0030): lo único que escribe en la partida para que se quede.
      ctx.capabilities.provide(STORY, !version ? unknown : live ? createStory(ctx, version, { read: live.field, unknown: live.unknown }) : noGame, 'engine'),
      // Más mundo a los lados (ADR 0064): solo cambia un dato de la cámara del mapa.
      ctx.capabilities.provide(WIDE_VIEW, !version ? unknown : game ? wideView(game.memory, game.region, version) : noGame, 'engine'),
      // El texto de golpe (ADR 0068): cambia el código fijo del juego, que se busca en la ROM.
      ctx.capabilities.provide(
        INSTANT_TEXT,
        !romFile ? noRom : game ? new GameInstantText({ ...game, texts: t, code: () => openArm9(romFile) }) : noGame,
        'engine',
      ),
      // La experiencia de los que no combaten (ADR 0044) y el tope de nivel (ADR 0056): cambian el código del combate.
      ctx.capabilities.provide(EXP_SHARE, exp, 'engine'),
      ctx.capabilities.provide(LEVEL_CAP, exp, 'engine'),
      // Los combates de la historia en pareja (ADR 0038): código propio dentro del juego, y la conexión por la app.
      ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
      // Y entre dos jugadores (ADR 0058), con el mismo código: un Blanco y un Negro también.
      ctx.capabilities.provide(PLAYER_BATTLE, 'player' in duel ? duel.player : duel, 'engine'),
      ctx.capabilities.provide(TRADE, trade ?? (!version ? unknown : !romFile ? noRom : noGame), 'engine'),
      ...(trade ? [ctx.capabilities.provide(STATE_LOCK, trade, 'engine')] : []),
      // De la ROM: no depende de la versión.
      ctx.capabilities.provide(GAME_TEXT, romFile ? gameText(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(SPRITES, romFile ? spriteReader(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(LEARNSETS, romFile ? learnsetReader(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(WILD_ENCOUNTERS, romFile ? wildEncounters(ctx, romFile, version) : noRom, 'engine'),
      ctx.capabilities.provide(MAP_ITEMS, romFile ? mapItems(ctx, romFile, version) : noRom, 'engine'),
    ];
    return {
      dispose() {
        if ('talk' in overworld) overworld.talk.cancel(); // que el juego no se quede esperando
        provided.forEach((p) => p.dispose());
      },
    };
  },
};
