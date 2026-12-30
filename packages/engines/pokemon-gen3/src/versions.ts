// Las versiones de Esmeralda como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { games } from './game';
import { hex } from './num';
import emeraldEn from '../versions/emerald-en.json';
import emeraldEs from '../versions/emerald-es.json';

/** Todas son de la RAM, y casi no cambian de un idioma a otro (#481). */
export const ADDRESSES = [
  /** El equipo, y aparte cuántos hay. */
  'party', 'partyCount',
  /** Los punteros a los dos bloques de la partida en marcha: el primero lleva el mapa, y el segundo, la Pokédex. Cambian de sitio. */
  'saveBlock1', 'saveBlock2',
  /** La cabecera del mapa cargado: a cero hasta que se entra en la partida. */
  'mapHeader',
  /** Las rutinas que lleva el juego en cada momento. */
  'main',
] as const;
export type Address = (typeof ADDRESSES)[number];

export interface GameVersion extends Record<Address, number> {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  language: string;
  /** Un sitio de la ROM donde el código del juego nombra cada dirección: si ahí hay otra, es otro programa. */
  usedAt: Record<Address, number>;
}

type VersionJson = Omit<GameVersion, Address | 'usedAt'> & Record<Address, string> & { usedAt: Record<Address, string> };

const parse = (raw: Record<Address, string>, where: string) => Object.fromEntries(ADDRESSES.map((a) => [a, hex(raw[a], `${where}.${a}`)])) as Record<Address, number>;

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p))) throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    return { ...v, ...parse(v, v.id), usedAt: parse(v.usedAt, `${v.id}.usedAt`), sha1: v.sha1.toLowerCase() };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([emeraldEs, emeraldEn]);
