import type { BattleSide, LearnsetMsg, LearnsetRequest, NamesMsg, NamesRequest, SpriteMsg, SpriteRequest } from '@ss-link/family-pokemon';

/** Un bando rival como lo ve la interfaz: el de `BATTLE` y lo que ya ha salido al campo en este combate. */
export interface EncounterSide extends BattleSide {
  /** Los huecos de `mons` que han estado en el campo alguna vez en este combate (en un salvaje, todos). */
  seen: number[];
}

/** Lo que la lógica (motor) envía a la interfaz: el combate, por bandos, o por qué no hay. */
export type EncounterMsg = { kind: 'wild' | 'trainer'; foes: EncounterSide[] } | { reason: string };

/** Todo lo que va por el canal, en los dos sentidos: el combate, y los nombres del juego (ADR 0042), los sprites (ADR 0035) y lo que aprende cada uno (ADR 0066), que pide la interfaz. */
export type EncounterPanelMessage = EncounterMsg | NamesMsg | NamesRequest | SpriteMsg | SpriteRequest | LearnsetMsg | LearnsetRequest;
