/** Lo que vale cada clase de entrenador de Platino, por su número (`sTrainerClassPrizeMul` en pret, y en el trozo 16 de `CPUS` y `CPUE`). */
// prettier-ignore
const byClass = [
  0, 0, 4, 4, 4, 4, 4, 8, 4, 8, 4, 8, 8, 8, 6, 12, 12, 12, 4, 8, 16, 16, 2, 16, 15, 15, 8, 20, 2, 8, 8, 30, 40, 40, 50, 50, 14, 16, 10, 15,
  15, 12, 4, 4, 1, 1, 8, 5, 12, 8, 8, 30, 6, 15, 15, 8, 8, 6, 6, 10, 5, 5, 30, 25, 30, 30, 30, 30, 30, 50, 14, 10, 20, 10, 30, 30, 30, 30, 30, 30,
  8, 8, 18, 8, 10, 18, 45, 20, 20, 10, 30, 30, 30, 30, 30, 25, 25, 0, 10, 0, 0, 0, 0, 0, 0,
];

/** El juego no tiene un valor para una clase que no esté: no hay premio. */
export const PRIZES = { byClass, unknown: 0 };
