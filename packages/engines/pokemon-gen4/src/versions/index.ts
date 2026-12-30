// Versiones de los juegos de la 4.ª generación como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { dataFor, game, games } from '../game';
import diamondEs from '../../versions/diamond-es.json';
import pearlEn from '../../versions/pearl-en.json';
import heartGoldEn from '../../versions/heart-gold-en.json';
import platinumEn from '../../versions/platinum-en.json';
import platinumEs from '../../versions/platinum-es.json';
import soulSilverEn from '../../versions/soul-silver-en.json';
import soulSilverEs from '../../versions/soul-silver-es.json';

/** Dónde está cada cosa dentro del bloque de la partida. */
export interface SaveLayout {
  party: number;
  location: number;
}

/** La forma del bloque en HeartGold y SoulSilver: es del programa, no de la versión, y vale en todos los idiomas. */
export const SAVE_LAYOUT: SaveLayout = game.saveLayout;

export interface GameVersion {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  language: string;
  /** Dirección fija que contiene el puntero al bloque de datos de la partida. */
  saveBlockPointer: number;
  /** Desplazamientos dentro del bloque de partida. */
  saveBlock: SaveLayout;
  /** Dirección fija con el puntero a la estructura del combate; null si aún no se conoce (se busca). */
  battlePointer: number | null;
}

export interface VersionJson {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  language: string;
  saveBlockPointer: string;
  battlePointer?: string;
}

const RAW: VersionJson[] = [soulSilverEs, soulSilverEn, heartGoldEn, platinumEs, platinumEn, diamondEs, pearlEn];

/** Solo hexadecimal (`0x…`) o decimal sin signo; nada de vacíos, negativos, decimales ni notación científica. */
const NUMBER = /^(0x[0-9a-f]+|\d+)$/i;

function num(v: string, where: string, { nonZero = false } = {}): number {
  const n = NUMBER.test(v.trim()) ? Number(v.trim()) : NaN;
  if (!Number.isSafeInteger(n) || (nonZero && n === 0)) throw new Error(`Versión de juego: valor inválido en ${where}: ${JSON.stringify(v)}`);
  return n;
}

/** Convierte los JSON de versión (direcciones como texto) en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  for (const v of raw) {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p))) throw Error(v.id + '.gameId');
  }
  return raw.map((v) => ({
    id: v.id,
    label: v.label,
    sha1: v.sha1.toLowerCase(),
    gameId: v.gameId,
    gameCode: v.gameCode,
    language: v.language,
    saveBlockPointer: num(v.saveBlockPointer, `${v.id}.saveBlockPointer`, { nonZero: true }),
    saveBlock: dataFor(v.gameId).saveLayout,
    battlePointer: v.battlePointer === undefined ? null : num(v.battlePointer, `${v.id}.battlePointer`, { nonZero: true }),
  }));
}

export function loadVersions(): GameVersion[] {
  return parseVersions(RAW);
}
