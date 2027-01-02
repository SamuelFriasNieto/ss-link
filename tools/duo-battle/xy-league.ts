// La Liga en xy.ts y xy-room.ts (ADR 0057): dónde espera cada miembro que se prueba y cómo se llega a su combate, en X e Y y en
// Rubí Omega y Zafiro Alfa. Los números van aquí otra vez a propósito: uno mal puesto en el motor falla.

/**
 * Cómo empieza el combate, ya en la sala: al pisar la casilla de un guion, al hablar con quien abre ese guion, o solo, con una
 * escena que espera a que una variable valga eso.
 */
export type Meet = { tile: number } | { talk: number } | { when: [variable: number, value: number] };
/** El momento de la historia en que se pone a la copia. */
export interface Moment {
  set?: number[];
  clear?: number[];
  vars?: [variable: number, value: number][];
}
export interface Member {
  map: number;
  meet: Meet;
  seat: string;
  /** La marca que deja vencerlo, y la de quien ya había ganado la Liga, si es otra. Null si no deja. */
  beaten: number | null;
  again?: number;
  /** Para que su escena no salte al llegar, sino cuando se le pida. */
  before?: Moment;
}
export interface League {
  member: Member;
  champion: Member;
  /** La marca de haber ganado la Liga. */
  cleared: number;
  /** Como está una partida que ya la ha ganado, además de esa marca. */
  veteran: Moment;
  /** El Salón de la Fama. Los créditos traen otro combate. */
  hall: number;
  more: true;
  /**
   * Los créditos pasan sin salir de la sala del último y acaban en un «FIN» que espera la A. La partida guardada se abre después en una
   * escena, en otro mapa.
   */
  stays?: true;
}

const XY: League = {
  // Malva y Dianta.
  member: { map: 251, meet: { tile: 1 }, seat: 'league-malva', beaten: 375 },
  champion: { map: 256, meet: { tile: 1 }, seat: 'league-diantha', beaten: null },
  cleared: 2640,
  veteran: { set: [2640] },
  hall: 257,
  more: true,
};
/** La escena de Máximo la primera vez: espera con la variable a 0, y con otro valor no hay nada. */
const STEVEN = { scene: 16545, waits: 0, off: 1 };
const ORAS: League = {
  // Sixto y Máximo.
  member: { map: 354, meet: { talk: 2 }, seat: 'league-sidney', beaten: 1740 + 553, again: 1740 + 909 },
  champion: {
    map: 358,
    meet: { when: [STEVEN.scene, STEVEN.waits] },
    seat: 'league-steven',
    beaten: 1740 + 557,
    before: { vars: [[STEVEN.scene, STEVEN.off]] },
  },
  cleared: 2720,
  // La segunda vuelta la abre la historia de después, que cada protagonista lleva en una de estas dos variables.
  veteran: {
    // Con las dos últimas, Sixto ya se ha presentado y espera de pie.
    set: [2720, ...[553, 554, 555, 556, 557].map((trainer) => 1740 + trainer), 1024],
    clear: [1023],
    vars: [
      [16498, 6],
      [16500, 6],
      [STEVEN.scene, 5],
    ],
  },
  hall: 365,
  more: true,
  stays: true,
};
export const leagueOf = (oras: boolean): League => (oras ? ORAS : XY);
