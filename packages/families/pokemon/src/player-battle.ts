import { defineKey } from '@ss-link/core';
import type { DuoPacket } from './capabilities';
import type { WirePokemon } from './wire';

/** La interacción es local. Solo se instala al pedirla con el mapa en marcha. */
export interface FriendInteraction {
  listen(): boolean;
  readonly peer: string | null;
  cancel(): void;
}

export const FRIEND_INTERACTION = defineKey<FriendInteraction>('pokemon.friend-interaction');

export interface BattleOptions {
  wager: number;
  exp: boolean;
  double: boolean;
}

export type BattleResult = 'won' | 'lost' | 'draw';

export interface PlayerStatus {
  /** Juegos que pueden combatir entre sí, con el mismo formato de paquetes. */
  rules: string;
  format: WirePokemon['format'];
  money: number;
  fighters: number;
  /** Null si está libre en el mapa. */
  busy: string | null;
}

/** ADR 0058. El motor conserva la partida y decide el resultado local. */
export interface PlayerBattle {
  status(): PlayerStatus;
  /** Reserva el mapa y entrega una copia del equipo entero. Null si ya no puede. */
  reserve(): WirePokemon[] | null;
  /** Comprueba el equipo rival y prepara el combate sin iniciarlo. */
  prepare(side: 0 | 1, options: BattleOptions, rival: readonly WirePokemon[]): boolean;
  /** Suelta la reserva sin liquidar, incluso después de preparar. */
  cancel(): void;
  start(): void;
  /** Valida también el contenido de cada paquete antes de entregarlo al juego. */
  exchange(received: readonly DuoPacket[]): DuoPacket[];
  surrender(): void;
  opponentLeft(): void;
  /** Una vez terminado el cierre local, incluida la restauración del equipo. */
  outcome(): BattleResult | null;
}

export const PLAYER_BATTLE = defineKey<PlayerBattle>('pokemon.player-battle');
