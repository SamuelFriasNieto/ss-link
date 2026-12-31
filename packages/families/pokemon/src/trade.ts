import { defineKey } from '@ss-link/core';
import { isTrainerName, type WirePokemon } from './wire';

/** Con quién se cambia, para que el juego ponga su nombre en la escena y en lo recibido. */
export interface TradeTrainer {
  name: string;
  /** Los dos números del entrenador juntos, como los guarda el juego. */
  id: number;
  female: boolean;
}

export interface TradeStatus {
  /** Juegos que pueden cambiar entre sí, con el mismo formato de Pokémon. No es el de los combates: puede juntar varios programas. */
  rules: string;
  format: WirePokemon['format'];
  /** Quién eres en tu partida, o null si aún no se puede leer. */
  trainer: TradeTrainer | null;
  /** Null si está libre en el mapa. */
  busy: string | null;
}

/** Un Pokémon de tu equipo, en su orden. */
export interface TradeMon {
  wire: WirePokemon;
  /** Por qué no se puede dar, o null. */
  blocked: string | null;
}

/**
 * `holding`: se ha pedido parar el juego. `held`: parado, esperando la orden. `trading`: en marcha, ya no se puede
 * deshacer. Acaba en `done` (hecho y guardado), `unsaved` (hecho, pero el juego no lo ha guardado todo) o `failed` (se ha
 * interrumpido, y no se sabe si llegó a hacerse).
 */
export type TradeState = 'idle' | 'holding' | 'held' | 'trading' | 'done' | 'unsaved' | 'failed';

/**
 * Cambiar un Pokémon del equipo por otro que llega de fuera (ADR 0082). El motor es dueño de todo lo que se escribe en el
 * juego; quien la usa pone de acuerdo a los dos jugadores.
 */
export interface Trade {
  status(): TradeStatus;
  /** Tu equipo, o null si ahora no se puede leer. */
  party(): TradeMon[] | null;
  /** Por qué no se puede recibir ese Pokémon, o null. Lo manda otro jugador: no es de fiar. */
  refuses(wire: WirePokemon): string | null;
  /**
   * Para el juego en el mapa, listo para cambiar `given` por `received`. False si algo ha cambiado o no se puede. No toca
   * la partida. Después, `state()` dice cuándo está parado; si la app deja de preguntar, el juego se suelta solo.
   */
  prepare(slot: number, given: WirePokemon, received: WirePokemon, partner: TradeTrainer): boolean;
  /** Parado, hace el cambio: guarda, pone la escena y la evolución, y vuelve a guardar. False si ya no estaba parado. */
  go(): boolean;
  /** Suelta el juego sin cambiar nada, y olvida el resultado del último. En marcha, no hace nada. */
  cancel(): void;
  /** Hay que llamarla en cada fotograma mientras no sea `idle`. */
  state(): TradeState;
}

export const TRADE = defineKey<Trade>('pokemon.trade');

/** Un entrenador que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseTradeTrainer(x: unknown): TradeTrainer | null {
  if (!x || typeof x !== 'object') return null;
  const { name, id, female } = x as Record<string, unknown>;
  if (typeof name !== 'string' || !isTrainerName(name) || typeof female !== 'boolean') return null;
  return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id <= 0xffffffff ? { name, id, female } : null;
}
