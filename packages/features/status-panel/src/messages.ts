import type { CareBlock, LearnsetMsg, LearnsetRequest, NamesMsg, NamesRequest, PartyMon, SpriteMsg, SpriteRequest } from '@ss-link/family-pokemon';

/**
 * Lo que la lógica del panel (motor) envía a su interfaz (ventana): tu equipo, o por qué no está. En combate, el equipo con
 * el que lucha el combate, y `active`, los huecos que están en el campo (#127). `care` (ADR 0063): null si ahora se puede
 * curar, o por qué no; sin él, este juego no sabe curar y no hay botón.
 */
export interface StatusMsg {
  party: { mons: PartyMon[]; source: 'engine' | 'scan'; active?: number[] } | { reason: string };
  care?: CareBlock | null;
}

/** La interfaz pide curar el equipo (ADR 0063). */
export interface HealRequest {
  t: 'heal';
}

/** Cómo ha acabado la cura pedida: hecha, por qué no se ha podido o, si el juego no la ha hecho a tiempo, `timeout`. `notice` lo cuenta con palabras: la app lo enseña como notificación sobre el juego, y con `failed`, como un fallo. */
export interface HealResultMsg {
  t: 'heal-result';
  result: 'healed' | 'timeout' | CareBlock;
  notice: string;
  failed?: true;
}

/** Todo lo que va por el canal, en los dos sentidos: el equipo, los sprites (ADR 0035), los nombres y lo que aprende cada uno (ADR 0066), que pide la interfaz, y la cura. */
export type StatusPanelMessage = StatusMsg | SpriteMsg | SpriteRequest | NamesMsg | NamesRequest | LearnsetMsg | LearnsetRequest | HealRequest | HealResultMsg;
