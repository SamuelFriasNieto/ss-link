// A quién se puede repetir en cada programa, sacado de los guiones: iguales en X y en Y (`docs/research/xy-historia.md`, rama
// `research/issue-452`), y en Rubí Omega y en Zafiro Alfa. Con su medalla, el guion de un líder dice una frase y acaba; por eso se mira
// ella, y no la marca de su entrenador, que en X e Y el juego no pone.
import type { ProgramData } from '../programs';

/** Un líder: su mapa, el guion que se abre al hablarle, su entrenador y su medalla. */
export interface Leader {
  map: number;
  script: number;
  trainer: number;
  badge: number;
}

export interface Repeatable {
  leaders: readonly Leader[];
  /** La escena y la música del combate del primer líder; los demás van seguidos, en el orden de las medallas. */
  scene: number;
  /** Los de la historia que llevan un guion de los corrientes: no se les pregunta. */
  story: readonly number[];
}

export const REPEATABLE: Record<ProgramData['programId'], Repeatable> = {
  // Corelia no está: al vencerla se va de su gimnasio (marca 702), y ningún guion la devuelve.
  xy: {
    leaders: [
      { map: 56, script: 2, trainer: 6, badge: 0 }, // Violeta
      { map: 160, script: 1, trainer: 76, badge: 1 }, // Lino
      { map: 191, script: 46, trainer: 22, badge: 3 }, // Amaro
      { map: 78, script: 3, trainer: 23, badge: 4 }, // Lem: su combate lo abre una casilla, y esto, hablarle después
      { map: 203, script: 27, trainer: 24, badge: 5 }, // Valeria
      { map: 215, script: 1, trainer: 25, badge: 6 }, // Ástrid
      { map: 226, script: 5, trainer: 26, badge: 7 }, // Édel
    ],
    scene: 48,
    story: [],
  },
  oras: {
    leaders: [
      { map: 441, script: 2, trainer: 561, badge: 0 }, // Petra
      { map: 428, script: 1, trainer: 563, badge: 1 }, // Marcial
      { map: 440, script: 1, trainer: 567, badge: 2 }, // Erico
      { map: 429, script: 2, trainer: 569, badge: 3 }, // Candela
      { map: 439, script: 2, trainer: 570, badge: 4 }, // Norman
      { map: 442, script: 2, trainer: 571, badge: 5 }, // Alana
      { map: 443, script: 16, trainer: 552, badge: 6 }, // Vito y Leti: un combate doble, y los dos abren el mismo guion
      { map: 444, script: 1, trainer: 572, badge: 7 }, // Plubio
    ],
    scene: 32,
    story: [944], // Blasco, en el Área de Combate
  },
};
