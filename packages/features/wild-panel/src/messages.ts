import type { NamesMsg, NamesRequest, SpriteMsg, SpriteRequest, WildHere } from '@ss-link/family-pokemon';

/**
 * Lo que la lógica (motor) envía a la interfaz: los salvajes del mapa actual con el nombre del sitio (null si no se
 * sabe), o por qué aún no los hay.
 */
export type WildMsg = (WildHere & { place: string | null }) | { reason: string };

/** Todo lo que va por el canal, en los dos sentidos: los salvajes, y los nombres del juego (ADR 0042) y los sprites (ADR 0035) que pide la interfaz. */
export type WildPanelMessage = WildMsg | NamesMsg | NamesRequest | SpriteMsg | SpriteRequest;
