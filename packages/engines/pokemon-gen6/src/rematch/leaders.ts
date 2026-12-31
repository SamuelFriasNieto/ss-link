// Los líderes que se pueden repetir, sacados de los guiones de su gimnasio (`docs/research/xy-historia.md`, rama `research/issue-452`):
// iguales en X y en Y. Con su medalla, el guion dice una frase y acaba; por eso se mira ella, y no la marca de su entrenador, que el
// juego no pone.
//
// Corelia no está: al vencerla se va de su gimnasio (marca 702), y ningún guion la devuelve.

/** Un líder: su mapa, el guion que se abre al hablarle, su entrenador y su medalla. */
export interface Leader {
  map: number;
  script: number;
  trainer: number;
  badge: number;
}

export const LEADERS: readonly Leader[] = [
  { map: 56, script: 2, trainer: 6, badge: 0 }, // Violeta
  { map: 160, script: 1, trainer: 76, badge: 1 }, // Lino
  { map: 191, script: 46, trainer: 22, badge: 3 }, // Amaro
  { map: 78, script: 3, trainer: 23, badge: 4 }, // Lem: su combate lo abre una casilla, y esto, hablarle después
  { map: 203, script: 27, trainer: 24, badge: 5 }, // Valeria
  { map: 215, script: 1, trainer: 25, badge: 6 }, // Ástrid
  { map: 226, script: 5, trainer: 26, badge: 7 }, // Édel
];

/** La escena y la música del combate de cada uno: van seguidas, en el orden de las medallas. */
export const sceneOf = (leader: Leader | undefined): number => (leader ? 48 + leader.badge : 0);
