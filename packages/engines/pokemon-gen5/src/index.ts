import { type EnginePlugin, type Key, MEMORY, ROM, unavailable, WIDE_VIEW } from '@ss-link/core';
import {
  BATTLE, DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, GAME_TEXT, INSTANT_TEXT, LEARNSETS, LEVEL_CAP, MAP_ITEMS, ON_SCREEN, OVERWORLD, PARTY, PARTY_CARE,
  PLAYER_BATTLE, POKEDEX, POSITION, REPEL, scanParty, SPRITES, STORY, WILD_ENCOUNTERS,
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
import { gameRepel } from './repel';
import { spriteReader } from './sprites';
import { createStory } from './story/story';
import { gameText } from './text';
import { loadVersions } from './versions';
import { wideView } from './wide-view';
import { outdoorMaps } from './zones';
import { wildEncounters } from './wild/wild-encounters';

export { identifyGen5 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** Lo que los demás juegos de la familia ya hacen y este todavía no: se dice, en vez de callar que falta. */
const NOT_YET: readonly Key<unknown>[] = [PLAYER_BATTLE];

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
    const version = versions.find((v) => v.id === match.versionId);
    // Sin datos de la versión (otro idioma), el equipo se busca por su contenido y lo demás no se sabe dónde está.
    const unknown = unavailable('No se sabe leer en esta versión del juego');
    const romFile = ctx.ports.get(ROM);
    const noRom = unavailable('No se puede leer la ROM');
    const overworld = version ? createOverworld(ctx, version, romFile ? outdoorMaps(romFile) : () => false) : unknown;
    const memory = ctx.ports.get(MEMORY);
    const region = memory?.regions()[0]?.name;
    const game = memory && region !== undefined ? { memory, region } : null;
    const noGame = unavailable('No se puede cambiar la memoria del juego');
    // El reparto y el tope cambian la misma cuenta del juego: son la misma pieza.
    const exp = !version ? unknown : !romFile ? noRom : game ? new GameExp({ ...game, battleCode: () => openOverlay(romFile, program.battleOverlay), badges: badgesReader(game, version) }) : noGame;
    const live = 'live' in overworld ? overworld.live : null;
    const save = game && version ? () => saveIn(memoryReader(game.memory, game.region).u32, version) : () => null;
    const repel = !version ? unknown : game && live ? gameRepel(game, version, live, romFile) : noGame;
    const noWild = () => 'blocksAll' in repel && repel.blocksAll();
    const duel = !version ? unknown : !romFile ? noRom : !game || !live || !(exp instanceof GameExp) ? noGame : new Duel({ ...game, gamePointer: version.gamePointer, badges: badgesReader(game, version), field: live.field, save, exp, noWild, ...romDuelData(romFile) });
    const provided = [
      ctx.capabilities.provide(OVERWORLD, overworld, 'engine'),
      ctx.capabilities.provide(FRIEND_INTERACTION, 'talk' in overworld ? overworld.talk : overworld, 'engine'),
      ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'),
      ctx.capabilities.provide(PARTY, version ? partyReader(ctx, version) : scanParty(ctx), 'engine'),
      ctx.capabilities.provide(POSITION, version ? positionReader(ctx, version) : unknown, 'engine'),
      ctx.capabilities.provide(POKEDEX, version ? pokedexReader(ctx, version) : unknown, 'engine'),
      ctx.capabilities.provide(BATTLE, version ? battleReader(ctx, version) : unknown, 'engine'),
      // Curar lo hace el juego (ADR 0063), por el mismo camino que los amigos. El repelente (ADR 0065) solo cambia datos.
      ctx.capabilities.provide(PARTY_CARE, !version ? unknown : game && live ? partyCare(ctx, game, version, live, romFile) : noGame, 'engine'),
      ctx.capabilities.provide(REPEL, repel, 'engine'),
      // La historia compartida (ADR 0030): lo único que escribe en la partida para que se quede.
      ctx.capabilities.provide(STORY, !version ? unknown : live ? createStory(ctx, version, { read: live.field, unknown: live.unknown }) : noGame, 'engine'),
      // Más mundo a los lados (ADR 0064): solo cambia un dato de la cámara del mapa.
      ctx.capabilities.provide(WIDE_VIEW, !version ? unknown : game ? wideView(game.memory, game.region, version) : noGame, 'engine'),
      // El texto de golpe (ADR 0068): cambia el código fijo del juego, que se busca en la ROM.
      ctx.capabilities.provide(INSTANT_TEXT, !romFile ? noRom : game ? new GameInstantText({ ...game, code: () => openArm9(romFile) }) : noGame, 'engine'),
      // La experiencia de los que no combaten (ADR 0044) y el tope de nivel (ADR 0056): cambian el código del combate.
      ctx.capabilities.provide(EXP_SHARE, exp, 'engine'),
      ctx.capabilities.provide(LEVEL_CAP, exp, 'engine'),
      // Los combates de la historia en pareja (ADR 0038): código propio dentro del juego, y la conexión por la app.
      ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
      // De la ROM: no depende de la versión.
      ctx.capabilities.provide(GAME_TEXT, romFile ? gameText(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(SPRITES, romFile ? spriteReader(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(LEARNSETS, romFile ? learnsetReader(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(WILD_ENCOUNTERS, romFile ? wildEncounters(ctx, romFile, version) : noRom, 'engine'),
      ctx.capabilities.provide(MAP_ITEMS, romFile ? mapItems(ctx, romFile, version) : noRom, 'engine'),
      ...NOT_YET.map((key) => ctx.capabilities.provide(key, unavailable('Todavía no está hecho para este juego'), 'engine')),
    ];
    return {
      dispose() {
        if ('talk' in overworld) overworld.talk.cancel(); // que el juego no se quede esperando
        provided.forEach((p) => p.dispose());
      },
    };
  },
};
