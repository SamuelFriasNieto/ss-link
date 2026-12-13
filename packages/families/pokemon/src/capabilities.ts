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

/** De quién es una partida: la reconoce en otra sala, otro día o tras cargar un estado (ADR 0030). */
export interface StoryRun {
  /** La historia de la partida: dos partidas solo comparten jefes si es la misma (`hgss`, la de HeartGold y SoulSilver). */
  story: string;
  /** El nombre del entrenador, ya como texto. */
  name: string;
  /** El ID del entrenador con su parte secreta (32 bits sin signo). El que enseña el juego es la mitad baja. */
  trainerId: number;
}

/** Un jefe de la historia: su clave, igual en todas las versiones del juego, y su nombre para la interfaz. */
export interface StoryBoss {
  key: string;
  name: string;
}

/** Lo que una partida acaba de recibir por un jefe, para contarlo: `['la Medalla Céfiro', 'la MT51']`. */
export interface StoryGift {
  boss: StoryBoss;
  got: string[];
}

/** La historia de una partida: qué jefes ha vencido, y alcanzar a otra que va por delante (ADR 0030). */
export interface Story {
  /** De quién es la partida cargada. No disponible sin partida empezada, o con una versión que no se reconoce. */
  run(): StoryRun | Unavailable;
  /** Los jefes vencidos en esta partida, en el orden de la historia. */
  beaten(): StoryBoss[] | Unavailable;
  /**
   * Los entrenadores corrientes (los que están por las rutas y los gimnasios) que ha vencido esta partida, por el número
   * que les da su juego, en orden. No disponible en los mismos casos que `beaten` (ADR 0033).
   */
  trainers(): number[] | Unavailable;
  /** El jefe con esa clave en esta historia, o null si no es de ella. */
  boss(key: string): StoryBoss | null;
  /**
   * Los jefes que esta partida debe tener vencidos: la lista completa cada vez, también vacía (sin pareja), y a menudo.
   * Quien la implementa da lo que falte solo cuando es seguro para el juego, nunca quita nada y nunca da dos veces lo
   * mismo. Lo que no es de esta historia se ignora. Devuelve lo que ha dado en esta llamada.
   *
   * `trainers`: los entrenadores corrientes que esta partida debe tener vencidos, con las mismas reglas. Dejan de retarla,
   * sin nada que contar: no salen en lo que devuelve.
   */
  catchUp(keys: readonly string[], trainers?: readonly number[]): StoryGift[];
}

/** Cómo se ve un Pokémon (ADR 0035): lo que decide su sprite. */
export interface MonLook {
  species: number;
  form: number;
  female: boolean;
  shiny: boolean;
  egg: boolean;
}

/** Una imagen RGBA por filas, transparente donde no hay Pokémon. */
export interface Sprite {
  width: number;
  height: number;
  rgba: Uint8Array;
}

/** Los sprites del propio juego, sacados de la ROM de quien los ve (ADR 0035). */
export interface SpriteReader {
  /** El de la pantalla de datos: el frontal de combate, quieto. Null si no se puede sacar. */
  front(look: MonLook): Promise<Sprite | null>;
}

export const PARTY = defineKey<PartyReader>('pokemon.party');
export const POSITION = defineKey<PositionReader>('pokemon.position');
export const BATTLE = defineKey<BattleReader>('pokemon.battle');
/** La ofrece cada motor que sepa hacerlo en la versión cargada: no hay respaldo genérico de familia. */
export const OVERWORLD = defineKey<Overworld>('pokemon.overworld');
/** La ofrece cada motor que sepa leer y escribir la historia de su juego: no hay respaldo genérico de familia. */
export const STORY = defineKey<Story>('pokemon.story');
/** Sin respaldo de familia: cada motor sabe dónde están los sprites en su ROM. */
export const SPRITES = defineKey<SpriteReader>('pokemon.sprites');
