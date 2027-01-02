// Los entrenadores corrientes de Esmeralda: los que están por los mapas y te retan al verte (ADR 0033). Es dato del juego,
// sacado de sus guiones: son los que combaten con la orden que los marca como vencidos.
//
// Quedan fuera a propósito:
// - Los líderes, Silvina, Tolo y Blasco, que son jefes (ver `bosses.ts`), y los demás combates con guion propio, como la Liga.
// - 51 a 56, Gabi y Ty, y los cuatro Winstrate: el propio juego les quita la marca o los cuenta de otra manera.
// - 65, 493 y 647, los de la caseta de la playa: al vencer al último se apunta el premio, y con las marcas solas se perdería.
import { numbersIn } from '@ss-link/family-pokemon';

// prettier-ignore
export const TRAINERS = numbersIn([
  [1, 9], [11, 15], [17, 19], [22, 29], [31, 31], [33, 33], [35, 39], [44, 46], [57, 59], [64, 64], [66, 66], [71, 83],
  [88, 100], [105, 109], [114, 115], [118, 119], [124, 131], [136, 138], [143, 146], [151, 172], [174, 174], [179, 183],
  [188, 196], [201, 206], [211, 218], [223, 227], [232, 238], [243, 249], [254, 256], [273, 275], [280, 281], [286, 287],
  [293, 294], [300, 302], [307, 307], [313, 313], [318, 327], [332, 334], [336, 345], [350, 353], [358, 359], [364, 364],
  [369, 369], [374, 378], [383, 387], [392, 392], [397, 408], [413, 420], [425, 429], [434, 436], [441, 461], [463, 464],
  [469, 476], [481, 481], [483, 484], [490, 492], [494, 496], [501, 513], [538, 540], [545, 547], [552, 554], [559, 561],
  [566, 567], [569, 569], [571, 580], [582, 587], [591, 591], [594, 598], [603, 605], [611, 621], [626, 632], [635, 635],
  [640, 642], [648, 655], [667, 681], [686, 687], [692, 733], [735, 767], [802, 803], [848, 850],
]);
