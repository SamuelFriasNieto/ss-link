// Lo que se lee de la memoria del juego, siempre a trozos: en la GBA son zonas sueltas (ADR 0074).
import { isUnavailable, type Memory, type MemoryView, unavailable, type Unavailable } from '@ss-link/core';
import { MAX_SPECIES_GEN3, type PartyMon3, type PartyReader, PK3_PARTY_SIZE, type Pokedex, type PositionReader, readParty3 } from '@ss-link/family-pokemon';
import { program } from './game';
import type { Texts } from './texts';
import type { GameVersion } from './versions';

export interface Game {
  memory: Memory;
  region: string;
  version: GameVersion;
  texts: Texts;
}

export const PARTY_SIZE = 6;
/** Una coordenada negativa, que el juego guarda con signo: la tiene un instante al salir de un mapa por arriba o por la izquierda. */
const NEGATIVE = 0x8000;

export const view = ({ memory, region }: Game, address: number, length: number) => memory.read(region, { address, length });
export const u32 = (game: Game, address: number) => view(game, address, 4)?.u32(address) ?? 0;

/** Si se ha entrado en la partida. En el título la del cartucho ya está cargada, pero aún se puede empezar otra. */
export const started = (game: Game) => u32(game, game.version.mapHeader) !== 0;

/** Si hay un combate en marcha. */
export function inBattle(game: Game): boolean {
  const { at, bit } = program.inBattle;
  const address = game.version.main + at;
  return ((view(game, address, 1)?.u8(address) ?? 0) & bit) !== 0;
}

/**
 * Lo que hay en los bloques de la partida. El juego los cambia de sitio (al entrar en un combate, por ejemplo), y puede
 * tardar más de un fotograma: el puntero ya es el nuevo y ahí aún no está la copia. Mientras, o si `read` ve que está a
 * medias (`between`), vale lo último que se leyó.
 */
export function steady<T extends object>(game: Game, read: () => T | Unavailable | 'between'): () => T | Unavailable {
  let last: T | null = null;
  return () => {
    if (!started(game)) {
      last = null;
      return unavailable(game.texts.notStarted);
    }
    const now = u32(game, game.version.main + program.vblank) ? read() : 'between';
    if (now === 'between') return last ?? unavailable(game.texts.loading);
    last = isUnavailable(now) ? null : now;
    return now;
  };
}

/** Un trozo del bloque al que lleva ese puntero, o null. El puntero se lee cada vez. */
export function inBlock(game: Game, pointer: number, at: number, size: number): DataView | null {
  const block = u32(game, pointer);
  const raw = block ? view(game, block + at, size)?.raw : null;
  return raw ? new DataView(raw.buffer, raw.byteOffset, raw.byteLength) : null;
}

/** En un combate en pareja, el juego tiene en su sitio el equipo de los dos: el de esta partida, y de quién son los huecos (`Duel.sharing`). */
export type Shared = () => { team: MemoryView; count: number; side: 0 | 1 } | null;

/** El equipo en vivo, también en un combate: el juego lucha con él. */
export function partyReader(game: Game, shared: Shared = () => null): PartyReader {
  let before: PartyMon3[] = [];
  return {
    read() {
      const { version, texts } = game;
      if (!started(game)) {
        before = [];
        return unavailable(texts.notStarted);
      }
      const own = shared();
      const count = own?.count ?? view(game, version.partyCount, 1)?.u8(version.partyCount);
      const team = own?.team ?? view(game, version.party, PARTY_SIZE * PK3_PARTY_SIZE);
      const beside = !own && inBattle(game) && (u32(game, version.battleFlags) & program.battle.partner) !== 0;
      // Junto a Máximo, el juego cuenta también a los tres que lleva él, detrás de los tuyos.
      const mons = count != null && team && readParty3(team, version.party, beside ? Math.min(count, PARTY_SIZE / 2) : count, before);
      if (!mons || (count && !mons.length)) return unavailable(texts.cannotRead);
      before = mons;
      return mons.length ? { mons, source: 'engine' } : unavailable(texts.noParty);
    },
  };
}

type Position = Exclude<ReturnType<PositionReader['read']>, Unavailable>;

export function positionReader(game: Game): PositionReader {
  const { place, world } = program;
  return {
    read: steady<Position>(game, () => {
      const at = inBlock(game, game.version.saveBlock1, place.at, place.size);
      if (!at) return unavailable(game.texts.cannotRead);
      const [x, y] = [at.getUint16(place.x, true), at.getUint16(place.y, true)];
      if (x >= NEGATIVE || y >= NEGATIVE) return 'between';
      return { world, mapId: (at.getUint8(place.group) << 8) | at.getUint8(place.map), x, y };
    }),
  };
}

export function pokedex(game: Game): Pokedex {
  const { size, caught, seen } = program.dex;
  const read = steady(game, () => {
    const lists = [caught, seen].map((at) => {
      const bits = inBlock(game, game.version.saveBlock2, at, size);
      return bits && new Set(Array.from({ length: MAX_SPECIES_GEN3 }, (_, i) => i + 1).filter((n) => bits.getUint8((n - 1) >> 3) & (1 << ((n - 1) & 7))));
    });
    const [owned, met] = lists;
    if (!owned || !met || [...owned].some((n) => !met.has(n))) return unavailable(game.texts.cannotRead);
    return { owned, met };
  });
  const list = (which: 'owned' | 'met') => () => {
    const now = read();
    return isUnavailable(now) ? now : now[which];
  };
  return { caught: list('owned'), seen: list('met') };
}
