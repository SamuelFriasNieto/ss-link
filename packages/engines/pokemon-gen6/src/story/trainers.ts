// Los entrenadores corrientes de X e Y: los que están por los mapas y te retan al verte (ADR 0033). Es dato del juego, igual en
// los dos, sacado de los personajes de sus mapas: son los de guion `3000 + n` o, el segundo de una pareja, `5000 + n`. Esos
// guiones llaman a los comunes 52 y 55, que son los que los marcan como vencidos.
//
// Quedan fuera a propósito:
// - Los líderes y los demás combates de la historia: el juego no los marca (ver `bosses.ts`).
// - 508, 509, 510, 516 y 517: solo están en los Laboratorios Lysson durante una misión de Handsome, después de la Liga.
// - 173, 373, 374 y 375, del gimnasio de Ciudad Fluxus: no son personajes con ese guion. Los marca Ástrid al ganarle.
import { numbersIn } from '@ss-link/family-pokemon';

// prettier-ignore
export const TRAINERS = numbersIn([
  [1, 1], [3, 3], [27, 27], [31, 32], [36, 37], [39, 50], [52, 53], [55, 61], [63, 72], [77, 92], [95, 102], [104, 106], [110, 110],
  [112, 116], [121, 124], [129, 129], [140, 153], [156, 158], [160, 165], [168, 172], [177, 182], [243, 243], [245, 245], [248, 248],
  [250, 250], [305, 306], [309, 312], [315, 316], [318, 320], [353, 353], [356, 357], [360, 372], [376, 379], [388, 404], [406, 406],
  [408, 416], [419, 434], [459, 460], [480, 484], [524, 524], [527, 550], [554, 558], [603, 603],
]);
