// Encuentra y vigila el mapa en marcha (ADR 0028): solo se toca el juego con uno que tiene la forma que debe y con todas las
// funciones encontradas.
import type { Memory } from '@ss-link/core';
import type { VersionData } from '../versions';
import { type Field, readField } from './field';
import { CODE_PART, findGameCode, type GameCode } from './game-code';

/** El código se carga con el mapa: se busca un rato y, si no está, es que este juego es otro. */
const SEARCHES = 10;
const SEARCH_EVERY_MS = 1000;
/** Con un mapa en marcha que no cuadra y nunca ha cuadrado, cuánto se espera antes de decir lo mismo. */
const DOUBT_MS = 10_000;

export interface FieldWatch {
  /** El mapa en marcha, o null: no hay, o no cuadra. */
  read(): Field | null;
  /** Las funciones del juego, si ya se han encontrado. */
  code(): GameCode | null;
  /** No se reconoce: no se sabe dónde está, el código no aparece, o hay un mapa que no cuadra desde hace rato. */
  unknown(): boolean;
}

export function watchField(memory: Memory, region: string, version: Pick<VersionData, 'gamePointer' | 'missing'>): FieldWatch {
  let code: GameCode | null = null;
  let searches = 0;
  let lastSearch = -Infinity;
  /** Alguna vez ha cuadrado: si luego no, es un momento. */
  let trusted = false;
  let doubtSince: number | null = null;

  const search = () => {
    const now = Date.now();
    if (searches >= SEARCHES || now - lastSearch < SEARCH_EVERY_MS) return;
    searches++;
    lastSearch = now;
    const view = memory.read(region, CODE_PART);
    code = view && findGameCode(view);
  };

  return {
    read() {
      const field = readField(memory, region, version.gamePointer);
      const found = typeof field === 'string' ? null : field;
      trusted ||= found !== null;
      doubtSince = trusted || field === 'none' ? null : (doubtSince ?? Date.now());
      if (found && !code) search();
      return found;
    },
    code: () => code,
    unknown: () => version.missing === true || (!code && searches >= SEARCHES) || (doubtSince !== null && Date.now() - doubtSince >= DOUBT_MS),
  };
}
