// Cómo se describe un jefe de la historia: qué deja en la partida vencerlo y cuándo se puede dar (ADR 0030 y 0053). Las tablas son
// de cada motor; `gameStory` las aplica igual en todos.

/** Algo que la partida cumple: una medalla, una marca puesta, una variable que ha llegado a un valor o un objeto clave. */
export type Condition = { badge: number } | { flag: number } | { var: number; min: number } | { item: number };

/** Lo que el juego cambia en la partida. */
export interface Changes {
  /** Marcas que pone y quita. */
  set?: number[];
  clear?: number[];
  /** Variables de la historia y el valor que alcanzan: solo suben, nunca bajan (salvo en `then`). */
  vars?: [number, number][];
  /** Variables que cuentan medallas: se les suma uno. */
  add?: number[];
  /**
   * Al final: si una variable vale justo eso, se pone otra, como hace el juego (con la tercera medalla, el Team Rocket
   * prepara la toma). Es lo único que puede bajar una variable.
   */
  then?: { if: [number, number]; set: [number, number] };
  /** Objetos clave y MO que da, y que hacen falta para seguir. Si ya los tiene, no se repiten; si no caben, el jefe espera. */
  items?: { item: number; name: string }[];
  /** Objetos clave que se lleva: los que el jugador entrega en esa escena. */
  take?: number[];
}

export interface Boss extends Changes {
  /** Su clave en la red: no cambia nunca. */
  key: string;
  /** Su nombre en la interfaz, para decir «ha vencido a…». */
  name: string;
  /** Un líder: su medalla, por su bit (0 a 7 en Johto, 8 a 15 en Kanto), que es también lo que dice que está vencido. */
  badge?: { bit: number; name: string };
  /**
   * Los demás: en qué se nota que está vencido. El juego solo marca como vencidos a los entrenadores corrientes, así que
   * depende de lo que deja cada escena.
   */
  done?: Condition;
  /**
   * Hasta que la partida no cumple esto, espera: es el momento en que el juego ya la enfrentaría a él. Antes, se saltaría
   * pasos que hacen falta (en el teatro de las chicas kimono dan Surf), o el propio juego volvería a poner la escena.
   * Tiene que cumplirlo todo.
   */
  ready?: Condition[];
  /** La MT que da, con la marca de que ya la ha dado. Sin marca, el juego no la apunta: se da si no se tiene. */
  tm?: { item: number; flag?: number; name: string };
  /** Lo que da sin que haga falta para seguir: se suma a lo que haya y, lo que no cabe, no se da, pero el jefe sí, como en el juego. Sin cantidad, uno. */
  bonus?: { item: number; quantity?: number; name: string }[];
  /** Los entrenadores de su gimnasio: el juego los da por vencidos al ganarle a él. */
  gym?: number[];
  /**
   * Pasos que la partida puede tener o no hechos: los que el juego pone entre llegar al jefe y pelear, y los que dependen
   * de otra cosa. Cada uno solo se aplica si falta (`unless`) y, si lo dice, si se cumple su condición (`when`).
   */
  steps?: (Changes & { unless: Condition; when?: Condition })[];
  /** Lo que solo pasa en uno de los juegos del programa (HeartGold o SoulSilver, Blanco o Negro), según de cuál sea la partida que lo recibe. */
  editions?: Record<string, Changes>;
  /**
   * Lo que prepara la escena que salta en la puerta al salir de su gimnasio (o de las ruinas de Helio, en Platino). Se retiene hasta que el jugador entra en él:
   * dado antes, saltaría al llegar a la ciudad por cualquier otro sitio, con los personajes colocados para la puerta.
   * Mientras tanto, la partida lleva puesta la marca de entrenador vencido del jefe (`leader`), que el juego ni pone ni
   * mira. No se puede deducir de la medalla y las variables: alguna baja después (la del almacén de Rocavelo, en Platino).
   * `room`: la sala del jefe, si no es el mapa por el que se entra. De ella solo se sale por él, así que también vale.
   */
  exit?: Changes & { map: number; room?: number; place: string; leader: number };
  /**
   * Mientras el jugador esté en uno de estos mapas no se da: donde está él, y donde salta una escena que deja lista. El mapa
   * solo crea a los personajes al cargarse, y una escena con alguien que falta puede colgar el juego.
   */
  awayFrom: number[];
}
