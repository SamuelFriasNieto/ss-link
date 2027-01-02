// Lo que se lee de la memoria del juego, siempre a trozos: en la 3DS son zonas sueltas (ADR 0074). Un objeto solo vale si es
// de la clase que se espera: con otro programa (la actualización 1.5) no se enseñan datos de otra cosa.
import { type Memory, unavailable, type Unavailable } from '@ss-link/core';
import { MAX_SPECIES_GEN6, Party6, type Pokedex, type PartyReader, type PositionReader } from '@ss-link/family-pokemon';
import { loadedModules, moduleSegment } from '@ss-link/system-3ds';
import { mapItems, streets } from './game';
import type { Texts } from './texts';
import type { GameVersion } from './versions';

export interface Game {
  memory: Memory;
  region: string;
  version: GameVersion;
  texts: Texts;
}

export const bytes = ({ memory, region }: Game, address: number, length: number) => memory.read(region, { address, length })?.bytes(address, length) ?? null;
const u32 = ({ memory, region }: Game, address: number) => memory.read(region, { address, length: 4 })?.u32(address) ?? null;
/** Lo que señala el puntero de `address`, o null si aún no señala nada. */
export const follow = (game: Game, address: number) => u32(game, address) || null;

/** El juego en marcha; `title`, si aún no lo hay, u `other`, si es otro programa. */
export function started(game: Game): number | 'title' | 'other' {
  const { program } = game.version;
  const holder = follow(game, game.version.gamePointer);
  const at = holder && follow(game, holder + program.running);
  if (!at) return 'title';
  const data = follow(game, at + program.gameData);
  return data && u32(game, data) === game.version.gameDataClass ? at : 'other';
}

/** El juego en marcha, o por qué no se puede leer. */
export function running(game: Game): number | Unavailable {
  const at = started(game);
  return typeof at === 'number' ? at : unavailable(at === 'title' ? game.texts.notStarted : game.texts.cannotRead);
}

/** El idioma de la partida, por su número, o null si aún no la hay o la ROM no trae textos en él. */
export function readLanguage(game: Game): number | null {
  const { program, archives } = game.version;
  const at = running(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  const language = data && bytes(game, data + program.language, 1)?.[0];
  return language && language in archives.messages ? language : null;
}

/** El mapa de la zona cargada, que también se sabe en un combate, o null. */
export function loadedMap(game: Game): number | null {
  const { program } = game.version;
  const at = started(game);
  const zone = typeof at === 'number' && follow(game, at + program.zone.at);
  const map = zone && bytes(game, zone + program.zone.map, 2);
  return map ? map[0] | (map[1] << 8) : null;
}

/** Si una marca de la partida está puesta, o null si no se pueden leer. */
export function flagReader(game: Game): ((flag: number) => boolean) | null {
  const { count } = mapItems.flags;
  const { program } = game.version;
  const { blocks, flags: first } = program.story;
  const context = running(game);
  const data = typeof context === 'number' && follow(game, context + program.gameData);
  const flags = data && bytes(game, data + blocks.events.memory + first, count >> 3);
  return flags ? (flag) => flag < count && (flags[flag >> 3] & (1 << (flag & 7))) !== 0 : null;
}

/** Una variable de la partida, o null si no se pueden leer. Cada una son 16 bits. */
export function variableReader(game: Game): ((id: number) => number) | null {
  const { program } = game.version;
  const { blocks, vars, flags } = program.story;
  const context = running(game);
  const data = typeof context === 'number' && follow(game, context + program.gameData);
  const raw = data && bytes(game, data + blocks.events.memory, flags);
  if (!raw) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.length);
  return (id) => view.getUint16(2 * (id - vars.first), true);
}

/** Si se juega con la chica, o null si no se puede leer. */
export function isGirl(game: Game): boolean | null {
  const { program } = game.version;
  const { blocks, profile } = program.story;
  const context = running(game);
  const data = typeof context === 'number' && follow(game, context + program.gameData);
  const gender = data && bytes(game, data + blocks.trainer.memory + profile.gender, 1);
  return gender ? gender[0] === 1 : null;
}

// Zukan6XY y Zukan6AO de PKHeX. X e Y distinguen los traídos de generaciones anteriores.
export function pokedex(game: Game): Pokedex {
  const { program } = game.version;
  const read = (what: 'caught' | 'seen') => {
    const context = running(game);
    if (typeof context !== 'number') return context;
    const data = follow(game, context + program.gameData);
    const { at, size, magic, caught, stride, foreign, lastForeign } = program.dex;
    const raw = data && bytes(game, data + at, size);
    if (!raw || new DataView(raw.buffer, raw.byteOffset, raw.length).getUint32(0, true) !== magic) return unavailable(game.texts.cannotRead);
    const result = new Set<number>();
    for (let bit = 0; bit < MAX_SPECIES_GEN6; bit++) {
      const has = (base: number) => (raw[base + (bit >> 3)] & (1 << (bit & 7))) !== 0;
      const owned = has(caught) || (foreign !== null && bit < lastForeign && has(foreign));
      const seen = has(caught + stride) || has(caught + 2 * stride) || has(caught + 3 * stride) || has(caught + 4 * stride);
      if (owned && !seen) return unavailable(game.texts.cannotRead);
      if (what === 'caught' ? owned : seen) result.add(bit + 1);
    }
    return result;
  };
  return { caught: () => read('caught'), seen: () => read('seen') };
}

/** Los 260 bytes de un Pokémon del equipo, o null. */
export function pokemon(game: Game, slot: number): Uint8Array | null {
  const { data, battle, dataSize, battleSize } = game.version.program.pokemon;
  const at = follow(game, slot);
  if (!at || u32(game, at) !== game.version.pokemonClass) return null;
  const [dataAt, battleAt] = [follow(game, at + data), follow(game, at + battle)];
  const parts = [dataAt && bytes(game, dataAt, dataSize), battleAt && bytes(game, battleAt, battleSize)];
  if (!parts[0] || !parts[1]) return null;
  const raw = new Uint8Array(dataSize + battleSize);
  raw.set(parts[0]);
  raw.set(parts[1], dataSize);
  return raw;
}

/** Dónde está el puntero a cada Pokémon del equipo de `team`, o null si no cuadra. */
export function teamSlots(game: Game, team: number): number[] | null {
  const { program } = game.version;
  // Un solo byte: en el de al lado, el juego deja un 1 al cambiar el orden del equipo.
  const count = bytes(game, team + program.partyCount, 1)?.[0];
  return count === undefined || count > program.partySize ? null : Array.from({ length: count }, (_, i) => team + i * 4);
}

/** El código del programa, que acaba en `end`. Son cuatro megas: solo para buscar en él. */
export const readProgram = ({ memory, region, version: { program } }: Game, end: number) =>
  memory.read(region, { address: program.start, length: end - program.start });

/** El equipo en vivo. En combate, el juego lucha con una copia suya y solo la vuelca aquí al acabar. */
export function partyReader(game: Game): PartyReader {
  const party = new Party6();
  return {
    read() {
      const at = running(game);
      if (typeof at !== 'number') return at;
      const team = follow(game, at + game.version.program.party);
      const slots = team && teamSlots(game, team);
      if (!slots) return unavailable(game.texts.cannotRead);
      const mons = party.read(slots.map((slot) => pokemon(game, slot)));
      return mons.length ? { mons, source: 'engine' } : unavailable(game.texts.noParty);
    },
  };
}

/** Las piezas del programa que hay cargadas, por su nombre, y dónde están. Cambian con lo que hay en la pantalla. */
export const modules = (game: Game) => loadedModules(game.memory, game.region, game.version.modulesPointer);

/** Lo más que admite la posición que viaja a los amigos (`parseWirePosition`). */
const MAX_TILE = 0xffff;

type Position = Exclude<ReturnType<PositionReader['read']>, Unavailable>;

/** La copia de cómo está el jugador que lleva la pieza del mapa, quien lo mueve y su personaje, o null si aún no lo tiene puesto. */
export function playerCopy(game: Game, field: number): { view: DataView; controller: number; character: number } | null {
  const { player } = game.version.program;
  const data = moduleSegment(game.memory, game.region, field, 'data');
  const copy = data && bytes(game, data.address + player.at, player.size);
  if (!copy) return null;
  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  const controller = view.getUint32(player.controller, true);
  const character = controller && follow(game, controller + player.character);
  if (!character || u32(game, character) !== game.version.characterClass) return null;
  return { view, controller, character };
}

/** Dónde está el jugador según la pieza del mapa, null si aún no lo tiene puesto, o `lost`: en una calle de Luminalia, sin sitio (#445). */
function placeIn(game: Game, field: number): Position | 'lost' | null {
  const { player, tile, world } = game.version.program;
  const view = playerCopy(game, field)?.view;
  if (!view) return null;
  const [x, height, z] = [0, 4, 8].map((o) => view.getFloat32(player.position + o, true));
  // Al volver de un combate y en algunas escenas está todo a cero. El mapa 0 es de verdad: lo que no puede ser es la posición.
  if (!x && !height && !z) return null;
  const [column, row] = [x, z].map((v) => Math.floor(v / tile));
  const inMap = (v: number) => v >= 0 && v <= MAX_TILE; // NaN tampoco pasa
  if (!inMap(column) || !inMap(row)) return null;
  const mapId = view.getUint16(player.map, true);
  return !column && !row && game.version.programId === 'xy' && streets[mapId] ? 'lost' : { world, mapId, x: column, y: row };
}

/** Dónde está el jugador ahora mismo: `title`, fuera de la partida; `lost`, atascado en una calle de Luminalia; null, no se sabe. */
export type Where = Position | 'title' | 'lost' | null;

export function whereIs(game: Game): Where {
  const { program } = game.version;
  const loaded = modules(game);
  if (program.titleModules.some((m) => loaded.has(m))) return 'title';
  const field = loaded.get(program.fieldModule);
  return field ? placeIn(game, field) : null;
}

/**
 * La posición en vivo. En los combates y en las pantallas que tapan el mapa, el juego lo quita de la memoria: se da la
 * última, que es donde se sigue estando. Se olvida al volver al título. La altura no se dice: en la familia una casilla
 * son dos números, y aquí el plano del mapa es X y Z.
 */
export function positionReader(game: Game): PositionReader {
  let last: Position | null = null;
  return {
    read() {
      const at = running(game);
      if (typeof at !== 'number') {
        last = null;
        return at;
      }
      const now = whereIs(game);
      if (now === 'title') {
        last = null;
        return unavailable(game.texts.notStarted);
      }
      if (now && now !== 'lost') last = now;
      return last ?? unavailable(game.texts.noMap);
    },
  };
}
