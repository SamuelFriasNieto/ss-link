/** El movimiento de las MT01 a MT92 y, detrás, de las MO01 a MO08, en su orden. Es la misma tabla en los cinco juegos, salvo la MO05. */
const MOVES = [
  264, 337, 352, 347, 46, 92, 258, 339, 331, 237, 241, 269, 58, 59, 63, 113, 182, 240, 202, 219, 218, 76, 231, 85, 87, 89, 216, 91, 94, 247, 280, 104, 115, 351,
  53, 188, 201, 126, 317, 332, 259, 263, 290, 156, 213, 168, 211, 285, 289, 315, 355, 411, 412, 206, 362, 374, 451, 203, 406, 409, 261, 318, 373, 153, 421, 371,
  278, 416, 397, 148, 444, 419, 86, 360, 14, 446, 244, 445, 399, 157, 404, 214, 363, 398, 138, 447, 207, 365, 369, 164, 430, 433,
  // La MO05 es Torbellino en HG/SS y Despejar en Sinnoh.
  15, 19, 57, 70, null, 249, 127, 431,
];
const FIRST = 328;

/** Qué movimiento enseña una MT o una MO de la cuarta generación, por su número de objeto; null si no lo es o depende del juego. */
export const machineMove = (item: number): number | null => MOVES[item - FIRST] ?? null;
