import type { NamesMsg, NamesRequest, PartyMon, SpriteMsg, SpriteRequest } from '@ss-link/family-pokemon';

/** Lo que la lógica del panel (motor) envía a su interfaz (ventana): tu equipo, o por qué no está. */
export interface StatusMsg {
  party: { mons: PartyMon[]; source: 'engine' | 'scan' } | { reason: string };
}

/** Todo lo que va por el canal, en los dos sentidos: el equipo, y los sprites que pide la interfaz (ADR 0035). */
export type StatusPanelMessage = StatusMsg | SpriteMsg | SpriteRequest | NamesMsg | NamesRequest;
