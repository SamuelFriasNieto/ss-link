import type { NamesMsg, NamesRequest, PartyMon, SpriteRequest } from '@ss-link/family-pokemon';

/** Lo que la lógica (motor) envía a la interfaz: los rivales en el campo, o por qué no hay. */
export type EncounterMsg = { opponents: PartyMon[] } | { reason: string };

/** Todo lo que va por el canal, en los dos sentidos: el combate, y los nombres del juego que pide la interfaz (ADR 0042). */
// `SpriteRequest` solo por el tipo: `useGameNames` exige un canal que admita las peticiones de la familia; este panel no pide sprites.
export type EncounterPanelMessage = EncounterMsg | NamesMsg | NamesRequest | SpriteRequest;
