import type { Leader } from '../../rematch/rematch';

/** Con quién empezaste (0, 1 o 2). Decide cuál de los tres del primer gimnasio te reta. */
const STARTER = 0x4030;

// Leídos en los guiones de la ROM (`a/0/5/7`), idénticos en `IRAS` y en `IRBS` (#395).
export const LEADERS: readonly Leader[] = [
  { map: 7, script: 3, trainer: 11, badge: 0, only: [STARTER, 0] }, // Zeo
  { map: 7, script: 5, trainer: 12, badge: 0, only: [STARTER, 2] }, // Millo
  { map: 7, script: 4, trainer: 13, badge: 0, only: [STARTER, 1] }, // Maíz
  { map: 19, script: 2, trainer: 21, badge: 1 }, // Aloe
  { map: 29, script: 20, trainer: 22, badge: 2 }, // Camus
  { map: 63, script: 1, trainer: 23, badge: 3 }, // Camila
  { map: 97, script: 1, trainer: 24, badge: 4 }, // Yakón
  { map: 108, script: 5, trainer: 25, badge: 5 }, // Gerania
  { map: 114, script: 1, trainer: 131, badge: 6 }, // Junco
  { map: 121, script: 1, trainer: 132, badge: 7, game: 'white' }, // Iris
  { map: 121, script: 1, trainer: 133, badge: 7, game: 'black' }, // Lirio
];
