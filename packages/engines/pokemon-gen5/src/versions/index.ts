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
}

type VersionJson = Omit<GameVersion, 'savePointer' | 'gamePointer'> & { savePointer: string; gamePointer: string };

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p))) throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    return { ...v, sha1: v.sha1.toLowerCase(), savePointer: hex(v.savePointer, `${v.id}.savePointer`), gamePointer: hex(v.gamePointer, `${v.id}.gamePointer`) };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([whiteEs, blackEs]);
