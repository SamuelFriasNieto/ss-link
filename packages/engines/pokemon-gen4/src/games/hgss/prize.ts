/** Lo que vale cada clase de entrenador, por su número. Es del juego, no de cada versión (`sPrizeMoneyTbl` en pret). */
// prettier-ignore
const byClass = [
  0, 0, 4, 4, 4, 4, 4, 8, 4, 8, 4, 8, 8, 8, 6, 12, 12, 12, 4, 8, 16, 16, 2, 16, 15, 15, 8, 20, 2, 8, 8, 8, 40, 40, 50, 50, 14, 16, 10, 15,
  15, 12, 4, 4, 1, 1, 8, 30, 12, 8, 8, 30, 6, 15, 15, 10, 8, 6, 6, 10, 5, 5, 10, 4, 8, 4, 30, 30, 16, 8, 30, 10, 30, 30, 30, 30, 30, 12, 12, 12,
  8, 8, 12, 8, 10, 18, 50, 30, 30, 30, 30, 30, 30, 30, 30, 25, 25, 0, 30, 0, 0, 0, 0, 30, 30, 30, 30, 30, 30, 50, 40, 30, 30, 8, 20, 8, 20, 10, 10, 25,
  30, 30, 16, 0, 45,
];

/** `unknown`: con una clase que no está, el juego usa la tercera de la tabla. */
export const PRIZES = { byClass, unknown: 4 };
