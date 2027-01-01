// Las versiones de los juegos como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { games } from '../game';
import { hex } from '../num';
import { type ProgramData, programOf } from '../programs';
import alphaSapphireEu from '../../versions/alpha-sapphire-eu.json';
import omegaRubyEu from '../../versions/omega-ruby-eu.json';
import xEu from '../../versions/x-eu.json';
import yEu from '../../versions/y-eu.json';

/** Una versión de un juego, con los datos de su programa. */
export interface GameVersion extends ProgramData {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  /** El número con el que el propio juego dice cuál es: lo miran los guiones. */
  number: number;
  /** Dirección fija con el puntero que lleva al juego en marcha. Nulo mientras la consola arranca. */
  gamePointer: number;
  /** Dirección fija con el puntero a la primera pieza del programa, de la que cuelgan las demás. */
  modulesPointer: number;
  /** Lo primero de un objeto dice de qué clase es: con otro número, lo que se ha encontrado es otra cosa. */
  gameDataClass: number;
  pokemonClass: number;
  characterClass: number;
  /** El salto del bucle principal que el juego da en cada vuelta, y a qué función va: de ahí se le piden las cosas (ADR 0074). */
  loopSite: number;
  loopStep: number;
  /** La lista de los objetos ocultos, y la de los Pokémon de los cubos de basura, que solo mira `n3ds`. Null donde aún no se usan. */
  hiddenItems: number | null;
  trashLists: number | null;
}

const ADDRESSES = ['gamePointer', 'modulesPointer', 'gameDataClass', 'pokemonClass', 'characterClass', 'loopSite', 'loopStep'] as const;
const LISTS = ['hiddenItems', 'trashLists'] as const;
type Address = (typeof ADDRESSES)[number];
type List = (typeof LISTS)[number];
type VersionJson = Omit<GameVersion, Address | List | keyof ProgramData> & Record<Address, string> & Partial<Record<List, string>>;

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p)))
      throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    const addresses = Object.fromEntries(ADDRESSES.map((a) => [a, hex(v[a], `${v.id}.${a}`)])) as Record<Address, number>;
    const lists = Object.fromEntries(LISTS.map((l) => [l, v[l] === undefined ? null : hex(v[l], `${v.id}.${l}`)])) as Record<List, number | null>;
    return { ...v, ...addresses, ...lists, ...programOf(v.gameId), sha1: v.sha1.toLowerCase() };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([xEu, yEu, omegaRubyEu, alphaSapphireEu]);
