// Versiones de HeartGold/SoulSilver como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import heartGoldEn from '../../versions/heart-gold-en.json';
import soulSilverEs from '../../versions/soul-silver-es.json';

/** Dónde está cada cosa dentro del bloque de la partida. */
export interface SaveLayout {
  party: number;
  location: number;
}

/**
 * La forma del bloque es del juego, no de la versión: HeartGold y SoulSilver la comparten en todos los idiomas. Se usa
 * con las versiones sin datos (ADR 0018).
 */
export const SAVE_LAYOUT: SaveLayout = { party: 0xa0, location: 0x1244 };

export interface HgssVersion {
  id: string;
  label: string;
  sha1: string;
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
  gameCode: string;
  language: string;
  saveBlockPointer: string;
  saveBlock: { party: string; location: string };
  battlePointer?: string;
}

const RAW: VersionJson[] = [soulSilverEs, heartGoldEn];

/** Solo hexadecimal (`0x…`) o decimal sin signo; nada de vacíos, negativos, decimales ni notación científica. */
const NUMBER = /^(0x[0-9a-f]+|\d+)$/i;

function num(v: string, where: string, { nonZero = false } = {}): number {
  const n = NUMBER.test(v.trim()) ? Number(v.trim()) : NaN;
  if (!Number.isSafeInteger(n) || (nonZero && n === 0)) throw new Error(`Versión HG/SS: valor inválido en ${where}: ${JSON.stringify(v)}`);
  return n;
}

/** Convierte los JSON de versión (direcciones como texto) en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): HgssVersion[] {
  return raw.map((v) => ({
    id: v.id,
    label: v.label,
    sha1: v.sha1.toLowerCase(),
    gameCode: v.gameCode,
    language: v.language,
    saveBlockPointer: num(v.saveBlockPointer, `${v.id}.saveBlockPointer`, { nonZero: true }),
    saveBlock: { party: num(v.saveBlock.party, `${v.id}.saveBlock.party`), location: num(v.saveBlock.location, `${v.id}.saveBlock.location`) },
    battlePointer: v.battlePointer === undefined ? null : num(v.battlePointer, `${v.id}.battlePointer`, { nonZero: true }),
  }));
}

export function loadVersions(): HgssVersion[] {
  return parseVersions(RAW);
}
