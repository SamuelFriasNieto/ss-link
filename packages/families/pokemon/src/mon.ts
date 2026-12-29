// Un Pokémon del equipo, sea de la generación que sea: lo que dan los lectores y enseña la interfaz.

/** Un valor por estadística: PS, Ataque, Defensa, At. Esp., Def. Esp. y Velocidad. */
export interface StatSet {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/** Las estadísticas, en el orden de la pantalla de datos del juego. */
export const STAT_ORDER = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const satisfies readonly (keyof StatSet)[];

/** Un movimiento que sabe un Pokémon, por su número (ver `moveName`), con los PP que le quedan. */
export interface MonMove {
  id: number;
  pp: number;
}

export interface PartyMon {
  /** De qué generación es el juego que lo lleva, si no es la 4.ª: algunas formas tienen otros tipos (ver `speciesTypes`). */
  generation?: 5 | 6;
  pid: number;
  species: number;
  nickname: string;
  level: number;
  hp: number;
  maxHp: number;
  /** Forma (Deoxys, Giratina, Rotom, Unown…); 0 es la normal. Cambia las stats base de algunas especies. */
  form: number;
  /** Un huevo: el juego no enseña sus datos. */
  egg: boolean;
  /** Si es hembra. Solo en la 6.ª generación, donde el PID no lo dice; solo local: no viaja por la sala. */
  female?: true;
  /** Naturaleza, de 0 a 24 (en Gen 4, el PID módulo 25; desde Gen 5, un dato suyo). Ver `natureInfo`. */
  nature: number;
  /** Habilidad (por su número, el mismo en todas las generaciones; 0 si no tiene). Ver `abilityName`. */
  ability: number;
  /** Si esa habilidad es la oculta de su especie. Solo desde la 5.ª generación. */
  hiddenAbility?: true;
  /** Estadísticas calculadas; `stats.hp` es el máximo de PS (igual que `maxHp`). */
  stats: StatSet;
  ivs: StatSet;
  evs: StatSet;
  /** El objeto que lleva, por su número en los juegos; 0 es ninguno. Ver `itemName`. */
  item: number;
  /** Los movimientos que sabe, en su orden (hasta 4, sin huecos vacíos), con los PP que le quedan. Solo local: no viaja por la sala. */
  moves: MonMove[];
}
