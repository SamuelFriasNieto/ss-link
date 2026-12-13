// Capacidades de la familia Pokémon (ADR 0009). Cambiar algo aquí es cambiar un contrato: necesita ADR y revisión.
import { defineKey, type Unavailable } from '@ss-link/core';
import type { PartyMon } from './gen4/pk4';

export interface PartyReader {
  /** `engine`: leído con los datos de la versión; `scan`: encontrado buscando en la memoria. */
  read(): { mons: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}

export interface PositionReader {
  /**
   * `world` agrupa los mapas que comparten numeración (ADR 0006, 0015): dos jugadores solo se ven en el mapa si
   * están en el mismo mundo. Es dato del motor o de la versión, nunca de una funcionalidad.
   */
  read(): { world: string; mapId: number; x: number; y: number } | Unavailable;
}

export interface BattleReader {
  /**
   * Los rivales que están en el campo en este momento (1 en un combate individual, 2 en uno doble). Sin combate,
   * no disponible con motivo. `engine`: leído con los datos de la versión; `scan`: estructura encontrada buscando.
   * Dónde está el combate depende de cada juego: no hay respaldo genérico de familia.
   */
  read(): { opponents: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}

export type Facing = 'up' | 'down' | 'left' | 'right';
export type ActorLook = 'boy' | 'girl';
export type ActorPace = 'walk' | 'run' | 'bike';

/** Un jugador tal como se ve en el mapa del juego (ADR 0028). */
export interface Actor {
  /** Como en `PositionReader`. */
  world: string;
  mapId: number;
  x: number;
  y: number;
  /** Está en el mapa grande de exteriores, donde las coordenadas siguen de una zona a la de al lado. */
  outdoors: boolean;
  facing: Facing;
  look: ActorLook;
  pace: ActorPace;
}

/** El mapa del juego por dentro: tu personaje y los de tus amigos (ADR 0028). */
export interface Overworld {
  /**
   * Tu personaje. `hidden`: está, pero los demás no deben dibujarlo (Surf, Vuelo). `away`: ahora no hay mapa (un combate,
   * el título). No disponible, con motivo: en esta versión del juego no se puede, o aún está arrancando.
   */
  self(): Actor | 'hidden' | 'away' | Unavailable;
  /**
   * Los amigos que deben verse, por el id de cada jugador: la lista completa cada vez. Se llama en cada `frame`, también
   * vacía. Quien la implementa los crea, los mueve y los quita cuando es seguro para el juego, y cuida de que ninguno
   * acabe en la partida guardada. Devuelve los ids de los que se ven ahora mismo.
   */
  show(friends: ReadonlyMap<string, Actor>): string[];
}

export const PARTY = defineKey<PartyReader>('pokemon.party');
export const POSITION = defineKey<PositionReader>('pokemon.position');
export const BATTLE = defineKey<BattleReader>('pokemon.battle');
/** La ofrece cada motor que sepa hacerlo en la versión cargada: no hay respaldo genérico de familia. */
export const OVERWORLD = defineKey<Overworld>('pokemon.overworld');
