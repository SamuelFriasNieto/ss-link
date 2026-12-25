// Las versiones de Blanco y Negro como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { games } from '../game';
import { hex } from '../num';
import blackEs from '../../versions/black-es.json';
import whiteEs from '../../versions/white-es.json';

export interface GameVersion {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  language: string;
  /** Dirección fija con el puntero a lo que gestiona la partida guardada. Lo hay desde que arranca. */
  savePointer: number;
  /** Dirección fija con el puntero a los datos del juego en marcha. Nulo en el título y en la introducción. */
  gamePointer: number;
  /** Dirección fija con el puntero al combate en marcha. Es del trozo de código 93: fuera de un combate puede haber cualquier cosa. */
  battlePointer: number;
}

const POINTERS = ['savePointer', 'gamePointer', 'battlePointer'] as const;
type Pointer = (typeof POINTERS)[number];
type VersionJson = Omit<GameVersion, Pointer> & Record<Pointer, string>;

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p))) throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    const pointers = Object.fromEntries(POINTERS.map((p) => [p, hex(v[p], `${v.id}.${p}`)])) as Record<Pointer, number>;
    return { ...v, ...pointers, sha1: v.sha1.toLowerCase() };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([whiteEs, blackEs]);
