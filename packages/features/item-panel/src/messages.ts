import type { MapItem, NamesMsg, NamesRequest } from '@ss-link/family-pokemon';

/**
 * Lo que la lógica (motor) envía a la interfaz: los objetos del mapa actual, el nombre del sitio (null si no se sabe) y la
 * casilla del jugador (null si no está en ese mapa o no se sabe), o por qué aún no los hay.
 */
export type ItemsMsg = { items: MapItem[]; place: string | null; at: { x: number; y: number } | null } | { reason: string };

/** Todo lo que va por el canal, en los dos sentidos: los objetos, y los nombres del juego (ADR 0042) que pide la interfaz. */
export type ItemPanelMessage = ItemsMsg | NamesMsg | NamesRequest;
