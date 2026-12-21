import type { NamesMsg, NamesRequest, SpriteMsg, SpriteRequest, WildHere } from '@ss-link/family-pokemon';

/** De las especies del mapa, las que la Pokédex de la partida tiene capturadas y vistas (ADR 0061). */
export interface WildDex {
  caught: number[];
  /** Incluye las capturadas. */
  seen: number[];
}

/**
 * Lo que la lógica (motor) envía a la interfaz: los salvajes del mapa actual con el nombre del sitio (null si no se
 * sabe) y lo que hay de ellos en la Pokédex (null si no se puede leer), o por qué aún no los hay.
 */
export type WildMsg = (WildHere & { place: string | null; dex: WildDex | null }) | { reason: string };

/** Todo lo que va por el canal, en los dos sentidos: los salvajes, y los nombres del juego (ADR 0042) y los sprites (ADR 0035) que pide la interfaz. */
export type WildPanelMessage = WildMsg | NamesMsg | NamesRequest | SpriteMsg | SpriteRequest;
