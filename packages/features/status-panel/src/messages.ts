import type { NamesMsg, NamesRequest, PartyMon, SpriteMsg, SpriteRequest } from '@ss-link/family-pokemon';

/**
 * Lo que la lógica del panel (motor) envía a su interfaz (ventana): tu equipo, o por qué no está. En combate, el equipo con
 * el que lucha el combate, y `active`, los huecos que están en el campo (#127).
 */
export interface StatusMsg {
  party: { mons: PartyMon[]; source: 'engine' | 'scan'; active?: number[] } | { reason: string };
}

/** Todo lo que va por el canal, en los dos sentidos: el equipo, y los sprites que pide la interfaz (ADR 0035). */
export type StatusPanelMessage = StatusMsg | SpriteMsg | SpriteRequest | NamesMsg | NamesRequest;
