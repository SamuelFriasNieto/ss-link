import { type EnginePlugin, type Key, ROM, unavailable, WIDE_VIEW } from '@ss-link/core';
import {
  BATTLE, DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, GAME_TEXT, INSTANT_TEXT, LEARNSETS, LEVEL_CAP, MAP_ITEMS, ON_SCREEN, OVERWORLD, PARTY, PARTY_CARE,
  PLAYER_BATTLE, POKEDEX, POSITION, REPEL, scanParty, SPRITES, STORY, WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { battleReader } from './battle';
import { games } from './game';
import { ENGINE_ID, identifyGen5 } from './identify';
import { mapItems } from './items/map-items';
import { learnsetReader } from './learnsets';
import { createOverworld } from './overworld/overworld';
import { partyReader, pokedexReader, positionReader } from './readers';
import { spriteReader } from './sprites';
import { gameText } from './text';
import { loadVersions } from './versions';
import { outdoorMaps } from './zones';
import { wildEncounters } from './wild/wild-encounters';

export { identifyGen5 } from './identify';
export { type GameVersion, loadVersions } from './versions';

const versions = loadVersions();

/** Lo que los demás juegos de la familia ya hacen y este todavía no: se dice, en vez de callar que falta. */
const NOT_YET: readonly Key<unknown>[] = [
  DUO_BATTLE, EXP_SHARE, FRIEND_INTERACTION, INSTANT_TEXT, LEVEL_CAP, PARTY_CARE,
  PLAYER_BATTLE, REPEL, STORY, WIDE_VIEW,
];

/** Motor Pokémon (5.ª generación): Blanco y Negro. */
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
    const provided = [
      ctx.capabilities.provide(OVERWORLD, overworld, 'engine'),
      ctx.capabilities.provide(ON_SCREEN, overworld, 'engine'),
      ctx.capabilities.provide(PARTY, version ? partyReader(ctx, version) : scanParty(ctx), 'engine'),
      ctx.capabilities.provide(POSITION, version ? positionReader(ctx, version) : unknown, 'engine'),
      ctx.capabilities.provide(POKEDEX, version ? pokedexReader(ctx, version) : unknown, 'engine'),
      ctx.capabilities.provide(BATTLE, version ? battleReader(ctx, version) : unknown, 'engine'),
      // De la ROM: no depende de la versión.
      ctx.capabilities.provide(GAME_TEXT, romFile ? gameText(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(SPRITES, romFile ? spriteReader(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(LEARNSETS, romFile ? learnsetReader(romFile) : noRom, 'engine'),
      ctx.capabilities.provide(WILD_ENCOUNTERS, romFile ? wildEncounters(ctx, romFile, version) : noRom, 'engine'),
      ctx.capabilities.provide(MAP_ITEMS, romFile ? mapItems(ctx, romFile, version) : noRom, 'engine'),
      ...NOT_YET.map((key) => ctx.capabilities.provide(key, unavailable('Todavía no está hecho para este juego'), 'engine')),
    ];
    return { dispose: () => provided.forEach((p) => p.dispose()) };
  },
};
