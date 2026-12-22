import { dataForMatch, isComplete } from './game';
import { type Disposable, type EngineMatch, type EnginePlugin, EMULATOR, isUnavailable, type Key, MEMORY, ROM, unavailable } from '@ss-link/core';
import { BATTLE, DUO_BATTLE, PLAYER_BATTLE, EXP_SHARE, FRIEND_INTERACTION, GAME_TEXT, LEVEL_CAP, ON_SCREEN, OVERWORLD, PARTY, PARTY_CARE, POKEDEX, POSITION, scanParty, SPRITES, STORY, WILD_ENCOUNTERS, type WildItem } from '@ss-link/family-pokemon';
import { openOverlay } from '@ss-link/system-nds';
import { type BattleData, battleReader, type BattleLocator, battleVia, searchBattle } from './battle';
import { partyReader, positionReader } from './capabilities';
import { Duel } from './duo-battle/duel';
import { loadPrevious } from './duo-battle/difficulty';
import { loadTeams } from './duo-battle/trainers';
import { loadYields } from './duo-battle/yields';
import { HgssLevelCap } from './exp-share/cap';
import { HgssExpShare } from './exp-share/exp-share';
import { ENGINE_ID, games, identifyGen4 } from './identify';
import { watchField } from './overworld/field-watch';
import { FollowerLook } from './overworld/follower-look';
import { SurfMount } from './overworld/surf-mount';
import { GameCaller } from './overworld/game-call';
import { installInteraction, type Interaction } from './overworld/interaction';
import { createOverworld } from './overworld/overworld';
import { loadBasePp } from './party-care/base-pp';
import { HgssPartyCare } from './party-care/party-care';
import { pokedexReader } from './pokedex';
import { blockAt, searchBlock } from './save-block';
import { spriteReader } from './sprites/sprites';
import { createStory, PROFILE, PROFILE_AT, readBadges } from './story/story';
import { gameText } from './text/names';
import { consoleHour } from './wild/console-hour';
import { loadHeldItems } from './wild/items';
import { wildEncounters } from './wild/wild-encounters';
import { type GameVersion, loadVersions } from './versions';

export { identifyGen4 } from './identify';
export { loadVersions, type GameVersion } from './versions';
export { gameText } from './text/names';

const versions = loadVersions();

/** Lo que solo se ofrece con todos los datos del programa (ADR 0008). */
const NEEDS_ALL: Key<unknown>[] = [
  DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, LEVEL_CAP, ON_SCREEN, OVERWORLD, PARTY_CARE, PLAYER_BATTLE, STORY, WILD_ENCOUNTERS,
];
const NOT_YET = 'Todavía no está hecho para este juego';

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
    const game = dataForMatch(match);
    const version = versions.find((v) => v.id === match.versionId);
    // Sin datos de esta versión (otro idioma o región) se busca el bloque de la partida (ADR 0018). Si no aparece, el
    // equipo se busca como en cualquier otro juego de la familia.
    const locate = version ? blockAt(version.saveBlockPointer) : searchBlock(game.saveLayout);
    const party = partyReader(ctx, locate, game.saveLayout, version ? undefined : scanParty(ctx));
    const position = positionReader(ctx, locate, game.saveLayout, game.world);
    // La Pokédex de la partida (ADR 0061): solo lee, dentro del bloque de la partida, con o sin datos de la versión.
    const pokedex = pokedexReader({
      block() {
        const view = ctx.memory();
        const at = view && locate(view);
        return typeof at === 'number' ? at : null;
      },
      read: (address, length) => ctx.memory()?.bytes(address, length) ?? null,
    });
    const provided: Disposable[] = [
      ctx.capabilities.provide(PARTY, party, 'engine'),
      ctx.capabilities.provide(POSITION, position, 'engine'),
      ctx.capabilities.provide(POKEDEX, pokedex, 'engine'),
    ];
    // El combate en curso (ADR 0024): por el puntero de la versión o buscándolo. Solo lee.
    const { battleLayout, battleContext, archives, textFiles, maps } = game;
    if (battleLayout && battleContext) {
      const data = { battleLayout, battleContext };
      const locators = version ? battleLocators(data, version, match.level) : [searchLocator(data)];
      provided.push(ctx.capabilities.provide(BATTLE, battleReader(ctx, party, locators), 'engine'));
    }
    // Los iconos (ADR 0035) y los nombres (ADR 0042) salen de la ROM: no dependen de la versión, solo del programa.
    const romFile = ctx.ports.get(ROM);
    if (romFile && archives) {
      provided.push(ctx.capabilities.provide(SPRITES, spriteReader(romFile, archives.icons), 'engine'));
      if (textFiles && maps !== undefined) provided.push(ctx.capabilities.provide(GAME_TEXT, gameText(romFile, { archives, textFiles, maps }), 'engine'));
    }
    const dispose = () => provided.forEach((d) => d.dispose());
    if (!isComplete(game)) {
      for (const key of NEEDS_ALL) provided.push(ctx.capabilities.provide(key, unavailable(NOT_YET), 'engine'));
      return { dispose };
    }
    // El mapa no depende de los datos de la versión: encuentra solo lo que necesita (ADR 0028). Lo vigila uno solo, que
    // comparten los amigos del mapa y la historia (ADR 0030).
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    const watch = memory && region !== undefined ? watchField(memory, region) : null;
    // Los dos ejecutan funciones del juego desde la misma tarea: se turnan en el mismo sitio.
    const caller = memory && region !== undefined ? new GameCaller(memory, region) : undefined;
    // La hora de la consola, que puede ser la elegida en la app (ADR 0026): dice qué salvajes salen.
    const hour = consoleHour(ctx.ports.get(EMULATOR));
    // El variocolor y el tamaño de los Pokémon de los amigos (ADR 0049) y el Pokémon de Surf debajo de un amigo (#133):
    // solo si se puede leer la ROM. Los dos buscan en el mismo trozo del mapa, que se lee una vez.
    let fieldOverlay: ReturnType<typeof openOverlay> | null = null;
    const fieldCode = romFile ? () => (fieldOverlay ??= openOverlay(romFile, game.fieldOverlay)) : null;
    const monLook = memory && region !== undefined && fieldCode ? new FollowerLook({ memory, region, fieldCode }) : undefined;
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
    const overworld = createOverworld(ctx, watch ?? undefined, caller, monLook, talk, surf, game.hiddenMaps);
    // Dónde sale cada uno en la pantalla (ADR 0048): solo si hay memoria que leer.
    provided.push(ctx.capabilities.provide(OVERWORLD, overworld, 'engine'));
    if (watch) provided.push(ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'));
    // Los salvajes del mapa (ADR 0060): de la tabla que el juego tiene cargada, sin datos de la versión. Los objetos que
    // pueden llevar salen de la ROM la primera vez que se piden.
    if (watch && memory && region !== undefined) {
      // Se leen una sola vez: una ROM sin esos datos no los tendrá después.
      let items: ReadonlyMap<number, WildItem[]> | null = null;
      let asked = false;
      provided.push(ctx.capabilities.provide(WILD_ENCOUNTERS, wildEncounters({
        field: () => watch.read()?.at ?? null,
        read: (address, length) => memory.read(region, { address, length })?.raw ?? null,
        hour,
        items() {
          if (!asked && romFile) {
            asked = true;
            loadHeldItems(romFile).then((m) => (items = m), () => undefined);
          }
          return items;
        },
      }), 'engine'));
    }
    if (watch && memory && region !== undefined) {
      provided.push(ctx.capabilities.provide(FRIEND_INTERACTION, {
        listen() {
          if (!watch.read()) return false;
          installed = installInteraction(memory, region);
          return installed !== null;
        },
        get peer() { return talk.peer; },
        cancel: () => talk.cancel(),
      }, 'engine'));
      provided.push({ dispose: () => talk.cancel() });
    }
    // Los combates tampoco dependen de la versión: solo de dónde está la partida (ADR 0038 y 0044).
    const provideBattles = () => {
      if (!memory || region === undefined || !watch || !caller) return;
      const save = () => {
        const view = ctx.memory();
        const block = view && locate(view);
        return typeof block === 'number' ? { party: block + game.saveLayout.party, profile: block + PROFILE_AT } : null;
      };
      // La experiencia del resto del equipo (ADR 0044): en un combate corriente la reparte el juego; en pareja, nosotros.
      const overlay = romFile ? openOverlay(romFile, game.battleOverlay) : Promise.resolve(null);
      const badges = () => {
        const profile = save()?.profile;
        const data = profile && memory.read(region, { address: profile, length: PROFILE.size })?.raw;
        return data ? readBadges(offset => data[offset]) : null;
      };
      const cap = romFile && new HgssLevelCap(memory, region, badges, romFile, overlay);
      if (cap) provided.push(ctx.capabilities.provide(LEVEL_CAP, cap, 'engine'));
      const share = romFile && new HgssExpShare({ memory, region, battleCode: () => overlay, party: () => save()?.party ?? null });
      if (share) provided.push(ctx.capabilities.provide(EXP_SHARE, share, 'engine'));
      // En qué mapa está: dice si va por la Liga y qué miembros le quedan (ADR 0057).
      const mapId = () => {
        const at = position.read();
        return isUnavailable(at) ? null : at.mapId;
      };
      const duel = new Duel({
        ...(game.partnerFlag !== undefined ? { partnerFlag: game.partnerFlag } : {}),
        mapId,
        hour,
        memory,
        region,
        watch,
        caller,
        save,
        yields: async () => (romFile ? loadYields(romFile) : null),
        previous: async () => (romFile ? loadPrevious(romFile) : null),
        teams: async () => (romFile ? loadTeams(romFile) : null),
        expRoom: (species, level, exp) => cap?.room(species, level, exp),
        percent: () => share?.percent ?? 0,
        ...(romFile ? { battleCode: () => openOverlay(romFile, game.battleOverlay), bagCode: () => openOverlay(romFile, game.bagOverlay) } : {}),
      });
      if (romFile) provided.push(ctx.capabilities.provide(PLAYER_BATTLE, duel.player, 'engine'));
      // Curar el equipo (ADR 0063): lo hace el juego, por el mismo `caller` que el mapa. Los PP base se leen de la ROM una sola vez, al
      // mirarlos por primera vez; sin ellos, nunca se da el equipo por curado.
      let basePp: ReadonlyMap<number, number> | null = null;
      let askedPp = false;
      provided.push(ctx.capabilities.provide(PARTY_CARE, new HgssPartyCare({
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
            loadBasePp(romFile).then((pp) => (basePp = pp), () => undefined);
          }
          return basePp?.get(move) ?? null;
        },
      }), 'engine'));
      provided.push(ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'));
    };
    provideBattles();
    provided.push(ctx.capabilities.provide(STORY, createStory(ctx, locate, game.saveLayout, watch), 'engine'));
    return { dispose };
  },
};
