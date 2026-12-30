import type { LearnsetMsg, LearnsetRequest, NamesMsg, NamesRequest, SpriteMsg, SpriteRequest, WildArea, WildExtra, WildHere } from '@ss-link/family-pokemon';

/** De las especies del mapa (y de las del buscador, desde que se piden), las que la Pokédex de la partida tiene capturadas y vistas (ADR 0061). */
export interface WildDex {
  caught: number[];
  /** Incluye las capturadas. */
  seen: number[];
}

/**
 * Lo que la lógica (motor) envía a la interfaz: los salvajes del mapa actual con el nombre del sitio (null si no se
 * sabe), lo que hay de ellos en la Pokédex (null si no se puede leer) y si se puede buscar en todos los mapas, o por qué
 * aún no los hay. `extras` es lo que tiene el juego de lo que hay que pedir, y `at`, la casilla del jugador, solo si hay casillas
 * que decir. Los grupos van todos: callar los que no se han pedido es cosa de la interfaz.
 */
export type WildMsg =
  | (WildHere & { place: string | null; dex: WildDex | null; search?: true; extras?: readonly WildExtra[]; at?: { x: number; y: number } })
  | { reason: string };

/** Los salvajes de un mapa, con el nombre de su sitio (null si no se sabe). */
export type NamedArea = Omit<WildArea, 'mapId'> & { place: string | null };

/** De la interfaz a la lógica: los salvajes de todos los mapas, para el buscador. */
export interface AreasRequest {
  t: 'areas';
}

/** De la lógica a la interfaz: los de todos los mapas, o null si no se pueden leer. */
export interface AreasMsg {
  t: 'areas';
  areas: NamedArea[] | null;
}

/** Todo lo que va por el canal, en los dos sentidos: los salvajes, los de todos los mapas (el buscador), y los nombres del juego (ADR 0042), los sprites (ADR 0035) y lo que aprende cada especie (ADR 0066), que pide la interfaz. */
export type WildPanelMessage = WildMsg | AreasMsg | AreasRequest | NamesMsg | NamesRequest | SpriteMsg | SpriteRequest | LearnsetMsg | LearnsetRequest;
