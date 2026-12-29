// Los entrenadores corrientes de Blanco y Negro: los que están por los mapas y te retan al verte (ADR 0033). Es dato del juego,
// sacado de los personajes de sus mapas: son los que llaman al guion común 863, que es el que los marca como vencidos.
//
// Quedan fuera a propósito:
// - Los líderes y los demás combates de la historia: el juego no los marca (ver `bosses.ts`).
// - Los de los estadios de Ciudad Mayólica (de 314 a 353, y 363): están para volver a combatir, y vienen y van.
// - 513, 514, 544, 545, 604 y 605: el propio juego les quita la marca.
// - 199, 200, 274, 517, 551, 600 y 609: combaten con guion propio. Los dos primeros van con su líder.
import { numbersIn } from '@ss-link/family-pokemon';

// prettier-ignore
export const TRAINERS = numbersIn([
  [1, 4], [7, 10], [14, 17], [19, 20], [26, 42], [44, 45], [47, 52], [66, 66], [68, 68], [70, 77], [84, 86], [93, 95], [97, 125],
  [127, 128], [134, 135], [138, 145], [148, 148], [150, 168], [170, 170], [178, 184], [186, 188], [190, 190], [193, 196], [198, 198],
  [201, 203], [212, 217], [221, 227], [233, 267], [269, 272], [275, 275], [290, 292], [298, 304], [310, 312], [389, 390], [408, 460],
  [501, 505], [518, 519], [531, 533], [546, 546], [549, 550], [553, 556], [568, 585], [606, 607], [611, 613],
]);
