type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
/** Una visita a un mapa: llegar a una casilla, andar o hablar, y mirar qué pasa. */
interface Visit {
  what: string;
  map: number;
  x: number;
  y: number;
  /** La altura, en casillas, en un juego que la pide para llegar. */
  height?: number;
  /** Antes pasa por este sitio: ahí se pone lo que esperaba a que entrara en él. */
  first?: Tile;
  /** Antes entra en este sitio y sale por su puerta, hacia abajo: aparece en el mapa de la visita, y ya no se le lleva. */
  enter?: { map: number; x: number; y: number };
  /** Hacia dónde anda y cuántas casillas. */
  walk?: [Direction, number];
  /** Habla con quien tenga encima. */
  talk?: boolean;
  /** ¿Salta una escena (algo que espera a que pulses)? Sin dar al jefe y una vez dado. */
  scene: { before: boolean; after: boolean };
  /** Quién está solo sin dar al jefe y quién solo una vez dado, por el número de personaje que les pone el mapa. */
  gone?: number[];
  arrives?: number[];
  /** Una vez dado, pulsando sin parar la escena tiene que acabar y dejar esta variable al menos así. */
  ends?: [number, number];
  /** Se puede dar estando ya en este mapa: aquí no hay nadie ni nada que cambie de golpe. */
  open?: boolean;
  /** Qué se pulsa para acabarla, si no es A (con A, César pide un Bonguri). */
  with?: 'B';
}
export interface SceneCase {
  /** El jefe, o un nombre para un grupo de entrenadores corrientes (`trainers`). */
  boss: string;
  /** Entrenadores corrientes que se dan en vez de un jefe (ADR 0033): no se cuentan, solo dejan de retarte. */
  trainers?: number[];
  /** El punto de la historia en el que el juego te enfrentaría a él. */
  vars?: [number, number][];
  flags?: number[];
  clear?: number[];
  /** Los objetos clave que tienen que verse en la mochila, uno por juego si cambian: [HeartGold, SoulSilver]. */
  items?: [number, number][];
  visits: Visit[];
}

export type Role<T> = T | { ausente: string };
export type Tile = { map: number; x: number; y: number; height?: number };
/** `walk`: hacia dónde hay que andar para que te vea; hacia arriba si no se dice. */
type Trainer = Tile & { trainer: number; size: number; walk?: Direction };
type Companion = Tile & {
  walk: string;
  facing: number;
  /** Lo que cambia el guion al ganar, de `value` a `won`: una variable o, si no la hay, una marca. */
  variable?: number;
  flag?: number;
  value: number;
  won: number;
  /** Cómo la deja al perder, si la cambia. */
  lost?: number;
  before: readonly (readonly number[])[];
  flags: readonly number[];
  trainers: readonly number[];
  /** Las marcas que hay que quitar para que la escena salte. */
  clear?: readonly number[];
  /** En qué mapa acaba el guion al ganar, si no es el mismo. */
  ends?: number;
  /** Los rivales de un combate suelto que hay en la misma escena antes del de acompañante. */
  first?: readonly number[];
};
/** Un miembro de la Liga. `early`: su marca se pone antes del combate. */
type Seat = Tile & { height?: number; who: string; seat: string };
/** `next`: los que retan después sin volver a mandar al jugador. `variables` y `flags`: las que hay que poner para que rete, y para que no haya personajes de otro momento. `hall`: el Salón de la Fama, si se pasa por él. `stops`: por qué la prueba acaba con el combate. */
type Champion = Seat & {
  hall?: number;
  next?: { seat: string; who: string }[];
  variables?: [id: number, value: number][];
  flags?: number[];
  cleared?: boolean;
  stops?: string;
};
export interface TestData {
  program: string;
  /**
   * La bandera de `arriveAt`, en un juego donde los combates aún solo se leen: las herramientas que no usan el motor para
   * escribir llevan al jugador cambiando su copia de la partida.
   */
  continueFlag?: number;
  VARS: number;
  FLAGS: number;
  NOWHERE: number;
  /** El primero de los cuatro récords de combates por conexión (`GameRecords`). */
  linkRecord: Role<{ first: number }>;
  /** Los pasos para llegar del arranque al mapa, si no le valen los de siempre. */
  toTheMap?: ({ wait: number } | { press: string; after: number })[];
  scenes: Role<SceneCase[]>;
  dialogue: Role<Tile>;
  outside: Role<Tile>;
  /** Una casilla con hierba alta tres más abajo, o hacia `walk`, y cuatro a su izquierda: donde salen los salvajes en pareja. */
  grass: Role<Tile & { walk?: 'UP' }>;
  /** Dónde se toca «Guardar» en la pantalla de abajo; sin ello, está en un menú que se abre con X. */
  saveTouch?: { x: number; y: number };
  /**
   * Un juego en el que los combates se juegan con los botones. `swap`: los toques con los que uno saca a su segundo Pokémon
   * desde el menú del combate. `ball`: los que lanzan la primera Ball de la mochila, y `flee`, el que huye.
   */
  buttons?: { swap: [number, number][]; ball?: [number, number][]; flee?: [number, number] };
  maps: number;
  samples: number[];
  storyBoss: Role<{ key: string }>;
  clear: number;
  roles: {
    approaching: Role<Trainer>;
    /** `second`: otro igual de flojo, donde dos puestos con el mismo cuentan como uno. */
    single: Role<{ trainer: number; second?: number }>;
    /** Cinco Pokémon o más. */
    many: Role<{ trainer: number }>;
    defeat: Role<{ trainer: number }>;
    boss: Role<{ trainer: number; hard: number[]; harder: number[] }>;
    companion: Role<Companion>;
    secondCompanion: Role<Companion>;
    /** Donde empieza la escena de la sala, que lleva al jugador hasta el miembro. `who`: su nombre en español. */
    league: Role<Seat & { flag: number; door?: number; early?: boolean }>;
    /** Abajo del sitio en el que reta: se llega andando hacia arriba. */
    champion: Role<Champion>;
    /** El de las veces siguientes, si es otro. */
    laterChampion?: Role<Champion>;
  };
}
