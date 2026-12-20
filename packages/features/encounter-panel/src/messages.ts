import type { BattleSide, NamesMsg, NamesRequest, SpriteRequest } from '@ss-link/family-pokemon';

/** Un bando rival como lo ve la interfaz: el de `BATTLE` y lo que ya ha salido al campo en este combate. */
export interface EncounterSide extends BattleSide {
  /** Los huecos de `mons` que han estado en el campo alguna vez en este combate (en un salvaje, todos). */
  seen: number[];
}

/** Lo que la lógica (motor) envía a la interfaz: el combate, por bandos, o por qué no hay. */
export type EncounterMsg = { kind: 'wild' | 'trainer'; foes: EncounterSide[] } | { reason: string };

/** Todo lo que va por el canal, en los dos sentidos: el combate, y los nombres del juego que pide la interfaz (ADR 0042). */
// `SpriteRequest` solo por el tipo: `useGameNames` exige un canal que admita las peticiones de la familia; este panel no pide sprites.
export type EncounterPanelMessage = EncounterMsg | NamesMsg | NamesRequest | SpriteRequest;
