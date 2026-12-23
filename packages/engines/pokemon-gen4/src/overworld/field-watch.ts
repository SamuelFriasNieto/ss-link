// Encuentra y vigila el mapa en marcha (ADR 0028). Lo usan los amigos del mapa y la historia compartida (ADR 0030): los
// dos solo tocan el juego con el mapa en marcha, comprobado y sin ninguna tarea suya (un menú, un diálogo, una puerta…).
import type { Memory } from '@ss-link/core';
import type { FieldProgram } from '../game';
import { type Field, readField } from './field';
import { CODE_PART, findGameCode, type GameCode } from './game-code';

/** El código del juego llega a la memoria al arrancar: se busca un rato y, si no está, es que esta versión es otra. */
const SEARCHES = 10;
const SEARCH_EVERY_MS = 1000;
/** Con un mapa en marcha que nunca ha cuadrado, cuánto se espera antes de decir que esta versión es otra. */
const DOUBT_MS = 10_000;

export interface FieldWatch {
  /** El mapa en marcha, ya comprobado, o null: no hay, no cuadra, o aún no se ha encontrado el código del juego. */
  read(): Field | null;
  /** Las funciones del juego, si ya se han encontrado. */
  code(): GameCode | null;
  /** Esta versión no se reconoce: su código no aparece, o hay un mapa que no cuadra desde hace rato. */
  unknown(): boolean;
}

export function watchField(memory: Memory, region: string, data: FieldProgram): FieldWatch {
  let code: GameCode | null = null;
  let searches = 0;
  let lastSearch = -Infinity;
  /** Lo encontrado se ha comprobado una vez con el mapa en marcha. */
  let trusted = false;
  /** Desde cuándo hay un mapa que no cuadra, si aún no se ha comprobado. */
  let doubtSince: number | null = null;

  return {
    read() {
      if (!code) {
        const now = Date.now();
        if (searches >= SEARCHES || now - lastSearch < SEARCH_EVERY_MS) return null;
        searches++;
        lastSearch = now;
        const view = memory.read(region, CODE_PART);
        code = view && findGameCode(view);
        if (!code) return null;
      }
      const read = readField(memory, region, code.fieldPointer, data);
      const found = typeof read === 'string' ? null : read;
      // Antes de fiarse: el protagonista tiene que estar donde dice el mapa (a media casilla, uno va un paso por detrás).
      if (found && !trusted) trusted = Math.abs(found.player.x - found.location.x) + Math.abs(found.player.z - found.location.z) <= 1;
      doubtSince = trusted || read === 'none' ? null : (doubtSince ?? Date.now());
      return trusted ? found : null;
    },
    code: () => code,
    unknown: () => (code ? doubtSince !== null && Date.now() - doubtSince >= DOUBT_MS : searches >= SEARCHES),
  };
}
