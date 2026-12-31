import { type ExpProgram, dataForMatch, hasDuo, hasExp, hasField, hasFree, hasMap, hasRepel, hasStory, hasTrade, hasWildDuo } from './game';
import {
  type Disposable,
  type EngineMatch,
  type EnginePlugin,
  EMULATOR,
  isUnavailable,
  type Key,
  MEMORY,
  ROM,
  SAVE_CHECK,
  STATE_LOCK,
  unavailable,
  WIDE_VIEW,
} from '@ss-link/core';
import {
  BATTLE,
  DUO_BATTLE,
  PLAYER_BATTLE,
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
import { GameCaller, openArm9, openOverlay } from '@ss-link/system-nds';
import { type BattleData, battleReader, type BattleLocator, battleVia, searchBattle } from './battle';
import { partyReader, positionReader } from './capabilities';
import { Duel } from './duo-battle/duel';
import { loadPrevious } from './duo-battle/evolutions';
import { duoTables } from './duo-battle/tables';
import { loadTeams } from './duo-battle/trainers';
import { loadYields } from './duo-battle/yields';
import { GameLevelCap } from './exp-share/cap';
import { GameExpShare } from './exp-share/exp-share';
import { ENGINE_ID, games, identifyGen4 } from './identify';
import { GameInstantText } from './instant-text/instant-text';
import { mapItemsOf } from './items/map-items';
import { watchField } from './overworld/field-watch';
import { createWideView } from './overworld/wide-view';
import { FollowerLook } from './overworld/follower-look';
import { SurfMount } from './overworld/surf-mount';
import { installInteraction, type Interaction } from './overworld/interaction';
import { createOverworld } from './overworld/overworld';
import { learnsetReader } from './moves/learnsets';
import { loadBasePp } from './party-care/base-pp';
import { GamePartyCare } from './party-care/party-care';
import { pokedexReader } from './pokedex';
import { GameRepel } from './repel/repel';
import { rematchData } from './rematch/data';
import { GameRematch } from './rematch/rematch';
import { blockAt, searchBlock } from './save-block';
import { spriteReader } from './sprites/sprites';
import { lastHalf } from './story/cartridge';
import { createStory, readBadges } from './story/story';
import { storyTables } from './story/tables';
import { gameText } from './text/names';
import { romTables } from './wild/all-encounters';
import { consoleHour } from './wild/console-hour';
import { wildOf } from './wild/wild-encounters';
import { type GameVersion, loadVersions } from './versions';
import { texts } from './texts';
import { GameTrade } from './trade/trade';

export { identifyGen4 } from './identify';
export { loadVersions, type GameVersion } from './versions';
export { gameText } from './text/names';

const versions = loadVersions();

const searchLocator = (data: BattleData): BattleLocator => ({ locate: searchBattle(data), source: 'scan' });

/**
 * El combate (ADR 0024): por el puntero de la versión si lo trae. Si la ROM solo coincide por código (no verificada) sus
 * punteros pueden no ser los suyos: se prueba el puntero y, si no vale, se busca la estructura.
 */
function battleLocators(data: BattleData, version: GameVersion, level: EngineMatch['level']): BattleLocator[] {
  if (version.battlePointer === null) return [searchLocator(data)];
  const byPointer: BattleLocator = { locate: battleVia(data, version.battlePointer), source: 'engine' };
  return level === 'exact' ? [byPointer] : [byPointer, searchLocator(data)];
}

/** Motor Pokémon (4.ª generación): el mismo código para todas sus versiones (ADR 0008). */
export const gen4Engine: EnginePlugin = {
  kind: 'engine',
  games,
  id: ENGINE_ID,
  name: 'Pokémon (4.ª generación)',
  systemId: 'nds',
  familyId: 'pokemon',
  identify: (rom) => identifyGen4(rom, versions),
  activate(ctx, match) {
    const t = texts[ctx.locale];
    const game = dataForMatch(match);
    const version = versions.find((v) => v.id === match.versionId);
    // Sin datos de esta versión (otro idioma o región) se busca el bloque de la partida (ADR 0018). Si no aparece, el
    // equipo se busca como en cualquier otro juego de la familia.
    const locate = version ? blockAt(version.saveBlockPointer, t) : searchBlock(game.saveLayout, t);
    const party = partyReader(ctx, locate, game.saveLayout, version ? undefined : scanParty(ctx));
    const position = positionReader(ctx, locate, game.saveLayout, game.world);
    const block = () => {
      const view = ctx.memory();
      const at = view && locate(view);
      return typeof at === 'number' ? at : null;
    };
    // La Pokédex de la partida (ADR 0061): solo lee, dentro del bloque de la partida, con o sin datos de la versión.
    const pokedex = pokedexReader({
      texts: t,
      block,
      read: (address, length) => ctx.memory()?.bytes(address, length) ?? null,
    });
    const provided: Disposable[] = [
      ctx.capabilities.provide(PARTY, party, 'engine'),
      ctx.capabilities.provide(POSITION, position, 'engine'),
      ctx.capabilities.provide(POKEDEX, pokedex, 'engine'),
    ];
    // Reconocer su partida (ADR 0081): el formato es del programa, con o sin datos de la versión.
    const { halves, cartridgeSize, footer } = game;
    if (halves && cartridgeSize !== undefined && footer) {
      const cartridge = { halves, cartridgeSize, footer };
      provided.push(ctx.capabilities.provide(SAVE_CHECK, { accepts: (save) => lastHalf(save, cartridge) !== null }, 'engine'));
    }
    // El combate en curso (ADR 0024): por el puntero de la versión o buscándolo. Solo lee.
    const { battleLayout, battleContext, battlerData, archives, textFiles, maps } = game;
    if (battleLayout && battleContext && battlerData) {
      const data = { battleLayout, battleContext, battlerData };
      const locators = version ? battleLocators(data, version, match.level) : [searchLocator(data)];
      provided.push(ctx.capabilities.provide(BATTLE, battleReader(ctx, party, locators), 'engine'));
    }
    // Los iconos (ADR 0035) y los nombres (ADR 0042) salen de la ROM: no dependen de la versión, solo del programa.
    const romFile = ctx.ports.get(ROM);
    if (romFile && archives) {
      provided.push(ctx.capabilities.provide(SPRITES, spriteReader(romFile, archives.icons), 'engine'));
      // Lo que aprende cada especie (ADR 0066), también.
      if (textFiles) provided.push(ctx.capabilities.provide(LEARNSETS, learnsetReader(romFile, { archives, textFiles }), 'engine'));
      if (textFiles && maps !== undefined) provided.push(ctx.capabilities.provide(GAME_TEXT, gameText(romFile, { archives, textFiles, maps }), 'engine'));
    }
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    // El texto instantáneo (ADR 0068): cambia el código fijo del juego, que se busca en la ROM.
    if (memory && region !== undefined && romFile && hasFree(game))
      provided.push(
        ctx.capabilities.provide(INSTANT_TEXT, new GameInstantText({ texts: t, program: game, memory, region, code: () => openArm9(romFile) }), 'engine'),
      );
    // El mapa no depende de los datos de la versión: encuentra solo lo que necesita (ADR 0028). Lo vigila uno solo, que
    // comparten los amigos del mapa, la historia (ADR 0030) y los salvajes. Leerlo pide menos datos que poner personajes.
    const map = hasMap(game) ? game : null;
    const watch = hasField(game) && memory && region !== undefined ? watchField(memory, region, game) : null;
    // La hora de la consola, que puede ser la elegida en la app (ADR 0026): dice qué salvajes salen.
    const hour = consoleHour(ctx.ports.get(EMULATOR));
    // El repelente constante (ADR 0065): cambia las tasas de la tabla del mapa o los pasos del Repelente, y solo si se pide.
    const repel =
      memory && region !== undefined && watch && hasRepel(game)
        ? new GameRepel(game, {
            locale: ctx.locale,
            read: (address, length) => memory.read(region, { address, length })?.bytes(address, length) ?? null,
            write: (address, bytes) => memory.write(region, address, bytes),
            field: () => watch.read(),
            unknown: () => watch.unknown(),
            block,
            romTable: romFile ? romTables(romFile, game) : () => null,
          })
        : null;
    provided.push(ctx.capabilities.provide(REPEL, repel ?? unavailable(t.notYet), 'engine'));
    // La revancha contra un vencido (ADR 0071): lleva su guion a uno nuestro en la memoria libre, solo mientras se pide.
    const again = rematchData(game);
    const rematch =
      memory && region !== undefined && watch && again && hasStory(game) && hasFree(game)
        ? new GameRematch({ program: game, data: again, memory, region, field: () => watch.read(), save: block })
        : null;
    provided.push(ctx.capabilities.provide(REMATCH, rematch ?? unavailable(t.notYet), 'engine'));
    // Los salvajes del mapa (ADR 0060): de la tabla que el juego tiene cargada, sin datos de la versión. Solo lee.
    const wild =
      memory && region !== undefined && watch
        ? wildOf(game, {
            texts: t,
            memory,
            region,
            rom: romFile,
            field: () => watch.read()?.at ?? null,
            block,
            hour,
            original: (table) => repel?.original(table, watch.read()?.map ?? -1) ?? table,
          })
        : null;
    if (wild) provided.push(ctx.capabilities.provide(WILD_ENCOUNTERS, wild.encounters, 'engine'));
    // Los objetos del mapa (ADR 0067): de la ROM y de las marcas de la partida. Solo lee.
    const items =
      romFile && watch
        ? mapItemsOf(game, {
            texts: t,
            rom: romFile,
            map: () => watch.read()?.map ?? null,
            block,
            read: (address, length) => ctx.memory()?.bytes(address, length) ?? null,
          })
        : null;
    if (items) provided.push(ctx.capabilities.provide(MAP_ITEMS, items, 'engine'));
    // Más mundo a los lados (ADR 0064): solo cambia datos de la cámara del mapa, y solo cuando se pide.
    if (watch && memory && region !== undefined && hasField(game))
      provided.push(ctx.capabilities.provide(WIDE_VIEW, createWideView(memory, region, game, watch), 'engine'));
    const dispose = () => provided.forEach((d) => d.dispose());
    // Los dos ejecutan funciones del juego desde la misma tarea: se turnan en el mismo sitio.
    const caller = memory && region !== undefined && map ? new GameCaller(memory, region, map) : undefined;
    // El variocolor y el tamaño de los Pokémon de los amigos (ADR 0049) y el Pokémon de Surf debajo de un amigo (#133):
    // solo si se puede leer la ROM. Los dos buscan en el mismo trozo del mapa, que se lee una vez.
    let fieldOverlay: ReturnType<typeof openOverlay> | null = null;
    const fieldCode = romFile && map ? () => (fieldOverlay ??= openOverlay(romFile, map.fieldOverlay)) : null;
    const monLook = memory && region !== undefined && fieldCode && game.followMon ? new FollowerLook({ memory, region, fieldCode }) : undefined;
    const surf = memory && region !== undefined && fieldCode ? new SurfMount({ memory, region, fieldCode }) : undefined;
    // El panel y los amigos en el mapa comparten la misma interacción. Registrar la capacidad
    // no instala los enganches, ni siquiera en una ROM que los admita (ADR 0058).
    let installed: Interaction | null = null;
    const talk: Interaction = {
      peer: null,
      current: (field) => installed?.current(field) ?? null,
      cancel() {
        this.peer = null;
        installed?.cancel();
      },
    };
    if (map) {
      const overworld = createOverworld(ctx, map, { shared: watch ?? undefined, calls: caller, monLook, talk, surf });
      provided.push(ctx.capabilities.provide(OVERWORLD, overworld, 'engine'));
      // Dónde sale cada uno en la pantalla (ADR 0048): solo si hay memoria que leer.
      if (watch) provided.push(ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'));
    } else provided.push(ctx.capabilities.provide(OVERWORLD, unavailable(t.notYet), 'engine'));
    if (map && watch && memory && region !== undefined) {
      provided.push(
        ctx.capabilities.provide(
          FRIEND_INTERACTION,
          {
            listen() {
              if (!watch.read()) return false;
              installed = installInteraction(memory, region, map);
              return installed !== null;
            },
            get peer() {
              return talk.peer;
            },
            cancel: () => talk.cancel(),
          },
          'engine',
        ),
      );
      provided.push({ dispose: () => talk.cancel() });
    }
    // La historia en pareja (ADR 0030): con los datos de la partida y las tablas de su programa, aunque le falte lo demás.
    const tables = storyTables(game, t);
    provided.push(ctx.capabilities.provide(STORY, tables && hasStory(game) ? createStory(ctx, locate, game, tables, watch) : unavailable(t.notYet), 'engine'));
    // La experiencia en los combates tampoco depende de la versión: solo de dónde está la partida.
    const provideExp = (exp: ExpProgram) => {
      if (!memory || region === undefined || !watch || !caller) return null;
      const save = () => {
        const view = ctx.memory();
        const block = view && locate(view);
        return typeof block === 'number' ? { party: block + game.saveLayout.party, profile: block + exp.profile.at } : null;
      };
      // La experiencia del resto del equipo (ADR 0044): en un combate corriente la reparte el juego; en pareja, nosotros.
      const overlay = romFile ? openOverlay(romFile, exp.battleOverlay) : Promise.resolve(null);
      const badges = () => {
        const profile = save()?.profile;
        const data = profile && memory.read(region, { address: profile, length: exp.profile.size })?.raw;
        return data ? readBadges(exp, (offset) => data[offset]) : null;
      };
      const cap = romFile && new GameLevelCap(exp, memory, region, badges, romFile, overlay, t);
      if (cap) provided.push(ctx.capabilities.provide(LEVEL_CAP, cap, 'engine'));
      const share = romFile && new GameExpShare({ texts: t, program: exp, memory, region, battleCode: () => overlay, party: () => save()?.party ?? null });
      if (share) provided.push(ctx.capabilities.provide(EXP_SHARE, share, 'engine'));
      return { memory, region, watch, caller, save, cap, share };
    };
    const inBattle = hasExp(game) ? provideExp(game) : null;
    // Los combates en pareja, igual (ADR 0038).
    const tablesOfDuo = duoTables(game);
    const provideBattles = () => {
      if (!inBattle) {
        for (const key of [DUO_BATTLE, PLAYER_BATTLE, PARTY_CARE] as Key<unknown>[])
          provided.push(ctx.capabilities.provide(key, unavailable(t.notYet), 'engine'));
        return null;
      }
      if (!tablesOfDuo || !hasDuo(game)) {
        for (const key of [DUO_BATTLE, PARTY_CARE] as Key<unknown>[]) provided.push(ctx.capabilities.provide(key, unavailable(t.notYet), 'engine'));
        return null;
      }
      const { memory, region, watch, caller, save, cap, share } = inBattle;
      const { archives } = game;
      // En qué mapa está: dice si va por la Liga y qué miembros le quedan (ADR 0057).
      const mapId = () => {
        const at = position.read();
        return isUnavailable(at) ? null : at.mapId;
      };
      const duel = new Duel({
        program: game,
        tables: tablesOfDuo,
        texts: t,
        mapId,
        slots: wild?.slots,
        noWild: repel?.blocksAll,
        memory,
        region,
        watch,
        caller,
        save,
        yields: async () => (romFile ? loadYields(romFile, archives.personal) : null),
        previous: async () => (romFile ? loadPrevious(romFile, archives.evolutions) : null),
        teams: async () => (romFile ? loadTeams(romFile, archives, game.trainerMon) : null),
        expRoom: (species, level, exp) => cap?.room(species, level, exp),
        percent: () => share?.percent ?? 0,
        // Las pantallas de los retos y lo de capturar: solo donde se ofrece alguno.
        ...(romFile && hasWildDuo(game)
          ? { battleCode: () => openOverlay(romFile, game.battleOverlay), bagCode: () => openOverlay(romFile, game.bagOverlay) }
          : {}),
      });
      provided.push(ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'));
      // Los retos cambian el código de combate de la ROM (ADR 0058).
      if (!hasWildDuo(game)) provided.push(ctx.capabilities.provide(PLAYER_BATTLE, unavailable(t.notYet), 'engine'));
      else if (romFile) provided.push(ctx.capabilities.provide(PLAYER_BATTLE, duel.player, 'engine'));
      // Curar el equipo (ADR 0063): lo hace el juego, por el mismo `caller` que el mapa. Los PP base se leen de la ROM una sola vez, al
      // mirarlos por primera vez; sin ellos, nunca se da el equipo por curado.
      let basePp: ReadonlyMap<number, number> | null = null;
      let askedPp = false;
      provided.push(
        ctx.capabilities.provide(
          PARTY_CARE,
          new GamePartyCare({
            read: (address, length) => memory.read(region, { address, length }),
            field: () => watch.read(),
            caller,
            party: () => save()?.party ?? null,
            fighting() {
              const battle = ctx.capabilities.get(BATTLE);
              return !isUnavailable(battle) && !isUnavailable(battle.read());
            },
            basePp(move) {
              if (!askedPp && romFile) {
                askedPp = true;
                loadBasePp(romFile, archives.moves).then(
                  (pp) => (basePp = pp),
                  () => undefined,
                );
              }
              return basePp?.get(move) ?? null;
            },
          }),
          'engine',
        ),
      );
      return duel;
    };
    const duel = provideBattles();
    // Los intercambios (ADR 0082): los hace el juego, y mientras tanto no se puede volver a un estado.
    const trade =
      inBattle && romFile && fieldCode && hasTrade(game)
        ? new GameTrade({
            program: game,
            texts: t,
            memory: inBattle.memory,
            region: inBattle.region,
            field: () => inBattle.watch.read(),
            caller: inBattle.caller,
            save: inBattle.save,
            saveCode: () => (game.trade.overlay === game.fieldOverlay ? fieldCode() : openOverlay(romFile, game.trade.overlay)),
            occupied: () => !!duel && duel.phase() !== 'idle',
          })
        : null;
    provided.push(ctx.capabilities.provide(TRADE, trade ?? unavailable(t.notYet), 'engine'));
    if (trade) provided.push(ctx.capabilities.provide(STATE_LOCK, trade, 'engine'));
    return { dispose };
  },
};
