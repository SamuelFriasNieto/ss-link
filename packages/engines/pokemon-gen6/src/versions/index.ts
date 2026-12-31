// Las versiones de X e Y como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { games } from '../game';
import { hex } from '../num';
import xEu from '../../versions/x-eu.json';
import yEu from '../../versions/y-eu.json';

export interface GameVersion {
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
  /** La lista de los objetos ocultos, y la de los Pokémon de los cubos de basura, que solo mira `n3ds`. */
  hiddenItems: number;
  trashLists: number;
}

const ADDRESSES = [
  'gamePointer',
  'modulesPointer',
  'gameDataClass',
  'pokemonClass',
  'characterClass',
  'loopSite',
  'loopStep',
  'hiddenItems',
  'trashLists',
] as const;
type Address = (typeof ADDRESSES)[number];
type VersionJson = Omit<GameVersion, Address> & Record<Address, string>;

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p)))
      throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    const addresses = Object.fromEntries(ADDRESSES.map((a) => [a, hex(v[a], `${v.id}.${a}`)])) as Record<Address, number>;
    return { ...v, ...addresses, sha1: v.sha1.toLowerCase() };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([xEu, yEu]);
