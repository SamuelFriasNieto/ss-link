// Las versiones de Blanco y Negro como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { games } from '../game';
import { hex } from '../num';
import blackEs from '../../versions/black-es.json';
import whiteEn from '../../versions/white-en.json';
import whiteEs from '../../versions/white-es.json';

/** Lo que cambia de sitio de una versión a otra. */
export interface VersionAddresses {
  /** Dirección fija con el puntero a lo que gestiona la partida guardada. Lo hay desde que arranca. */
  savePointer: number;
  /** Dirección fija con el puntero a los datos del juego en marcha. Nulo en el título y en la introducción. */
  gamePointer: number;
  /** Dirección fija con el puntero al combate en marcha. Es del trozo de código 93: fuera de un combate puede haber cualquier cosa. */
  battlePointer: number;
  /** Dirección fija con el puntero a lo que lleva los botones. */
  buttonsPointer: number;
  /** Los enjambres, en el orden del juego: el mapa y la especie. */
  outbreaks: readonly (readonly [map: number, species: number])[];
}

export interface GameVersion extends VersionAddresses {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  language: string;
}

/**
 * Lo que usa el motor de la versión con la que se juega. Sin datos suyos, las direcciones salen de su ROM un momento después
 * de empezar (`search.ts`): hasta entonces son 0, que no señala a nada. Hay que mirarlas cada vez, no copiarlas.
 */
export interface VersionData extends Readonly<VersionAddresses> {
  readonly gameId: string;
  /** Se han buscado en la ROM y no están: lo que depende de ellas se queda apagado. */
  readonly missing?: boolean;
  /** Cuando se sabe si las hay. Sin él, ya se saben. */
  readonly ready?: Promise<boolean>;
}

const ADDRESSES = ['savePointer', 'gamePointer', 'battlePointer', 'buttonsPointer'] as const;
type Address = (typeof ADDRESSES)[number];
type VersionJson = Omit<GameVersion, Address | 'outbreaks'> & Record<Address, string> & { outbreaks: number[][] };

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p)))
      throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    const addresses = Object.fromEntries(ADDRESSES.map((a) => [a, hex(v[a], `${v.id}.${a}`)])) as Record<Address, number>;
    const outbreaks = v.outbreaks.map((pair): [number, number] => {
      if (pair.length !== 2 || !pair.every(Number.isInteger)) throw new Error(`Datos del juego: ${v.id}.outbreaks no son parejas de mapa y especie`);
      return [pair[0], pair[1]];
    });
    return { ...v, ...addresses, outbreaks, sha1: v.sha1.toLowerCase() };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([whiteEs, blackEs, whiteEn]);
