// Dónde se nota en el juego que un jefe está vencido: a qué casilla ir y qué tiene que pasar, para `tools/story/scenes.ts`. Sale
// de las casillas y los personajes de cada mapa (`a/1/2/5`) y de sus guiones (`a/0/5/7`).
import type { Place } from './travel';

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
interface Visit extends Place {
  what: string;
  /** Antes pasa por este sitio: ahí se pone lo que esperaba a que entrara en él. */
  first?: Place;
  walk?: [Direction, number];
  talk?: boolean;
  scene: { before: boolean; after: boolean };
  gone?: number[];
  arrives?: number[];
  ends?: [variable: number, atLeast: number];
  open?: boolean;
}
interface Case {
  boss: string;
  vars?: [variable: number, value: number][];
  flags?: number[];
  clear?: number[];
  visits: Visit[];
}

const gone = { before: true, after: false };
const appears = { before: false, after: true };
const calm = { before: false, after: false };

// prettier-ignore
export const SCENES: Case[] = [
  { boss: 'n-accumula', visits: [
    { what: 'N, en Pueblo Terracota', map: 397, x: 789, y: 659, walk: ['UP', 3], scene: gone, gone: [4, 5], arrives: [1, 2, 3] },
  ] },
  { boss: 'bianca-route-2', visits: [{ what: 'Bel, en la Ruta 2', map: 319, x: 787, y: 615, walk: ['UP', 3], scene: gone }] },
  { boss: 'cheren-striaton', visits: [
    { what: 'Cheren, en la escuela', map: 15, x: 9, y: 3, talk: true, scene: { before: true, after: true }, ends: [0x4088, 0] },
    { what: 'quien tapa el gimnasio', map: 6, x: 787, y: 592, scene: calm, gone: [7], arrives: [8] },
  ] },
  { boss: 'gym-striaton', vars: [[0x4088, 0]], flags: [538], clear: [539], visits: [
    { what: 'a la salida del gimnasio', first: { map: 7, x: 11, y: 41 }, map: 6, x: 787, y: 590, scene: appears, gone: [8], arrives: [9], ends: [0x4088, 2] },
  ] },
  { boss: 'cheren-route-3', visits: [
    { what: 'Cheren, en la Ruta 3', map: 321, x: 715, y: 563, walk: ['RIGHT', 3], scene: gone, gone: [5, 7, 21], arrives: [4, 6] },
  ] },
  { boss: 'n-nacrene', visits: [{ what: 'N, delante del museo', map: 16, x: 644, y: 584, walk: ['UP', 2], scene: gone }] },
  { boss: 'gym-lenora', visits: [
    { what: 'el robo del museo', first: { map: 19, x: 4, y: 17, height: 2 }, map: 17, x: 12, y: 7, walk: ['DOWN', 3], scene: appears, ends: [0x4084, 3] },
    { what: 'Camus, en el Bosque Azulejo', map: 154, x: 594, y: 584, walk: ['LEFT', 3], scene: appears },
  ] },
  { boss: 'gym-burgh', visits: [{ what: 'al volver a Ciudad Porcelana', map: 31, x: 25, y: 50, scene: appears, ends: [0x40af, 5] }] },
  { boss: 'bianca-castelia', visits: [{ what: 'Bel, en el Acceso Porcelana', map: 51, x: 4, y: 11, walk: ['UP', 3], scene: gone }] },
  { boss: 'cheren-route-4', visits: [{ what: 'Cheren, en la Ruta 4', map: 326, x: 429, y: 587, walk: ['UP', 3], scene: gone, gone: [11] }] },
  { boss: 'n-nimbasa', visits: [{ what: 'N, en el parque de Ciudad Mayólica', map: 64, x: 20, y: 14, height: 1, walk: ['RIGHT', 3], scene: gone, gone: [4, 5, 6] }] },
  { boss: 'gym-elesa', visits: [
    { what: 'Camila, fuera del gimnasio', map: 63, x: 13, y: 42, height: 2, scene: calm, gone: [5] },
    { what: 'el parque de Ciudad Mayólica', map: 64, x: 37, y: 13, height: 1, scene: calm, arrives: [7] },
  ] },
  { boss: 'cheren-route-5', visits: [
    { what: 'Cheren, en la Ruta 5', map: 329, x: 374, y: 439, walk: ['LEFT', 3], scene: gone, arrives: [10, 14] },
    { what: 'Yakón, junto al puente', map: 329, x: 341, y: 433, walk: ['LEFT', 3], scene: appears, ends: [0x4093, 3] },
  ] },
  { boss: 'gym-clay', visits: [{ what: 'Bel, en Ciudad Fayenza', map: 96, x: 166, y: 405, walk: ['LEFT', 3], scene: appears }] },
  { boss: 'bianca-driftveil', visits: [{ what: 'Bel, en Ciudad Fayenza', map: 96, x: 166, y: 405, walk: ['LEFT', 3], scene: gone }] },
  { boss: 'n-chargestone', visits: [
    { what: 'N, en la Cueva Electrorroca', map: 195, x: 68, y: 13, height: 1, walk: ['LEFT', 3], scene: gone, gone: [0, 1, 4] },
    { what: 'el Equipo Plasma, en el piso de abajo', map: 196, x: 41, y: 9, scene: calm, gone: [3, 4, 5, 6, 7, 10, 11] },
  ] },
  { boss: 'gym-skyla', visits: [
    { what: 'a la salida del gimnasio', first: { map: 108, x: 14, y: 38 }, map: 107, x: 78, y: 270, scene: appears, arrives: [13], ends: [0x4099, 3] },
  ] },
  { boss: 'cheren-twist', visits: [{ what: 'Cheren, en el Monte Tuerca', map: 198, x: 146, y: 207, walk: ['LEFT', 3], scene: gone, gone: [1, 2] }] },
  { boss: 'gym-brycen', visits: [
    { what: 'a la salida del gimnasio', first: { map: 114, x: 16, y: 61 }, map: 113, x: 172, y: 170, height: 3, scene: appears, arrives: [0, 1], ends: [0x4097, 4] },
    { what: 'la Torre Duodraco', map: 205, x: 179, y: 148, height: 3, walk: ['UP', 3], scene: appears, ends: [0x40a7, 2] },
  ] },
  // 739: ya no están los dos que cortan el paso.
  { boss: 'bianca-route-8', flags: [739], visits: [{ what: 'Bel, en la Ruta 8', map: 345, x: 243, y: 182, walk: ['UP', 3], scene: gone }] },
  { boss: 'gym-opelucid', visits: [
    { what: 'a la salida del gimnasio', first: { map: 121, x: 26, y: 48 }, map: 120, x: 430, y: 136, scene: appears, ends: [0x40b8, 2] },
  ] },
  { boss: 'cheren-route-10', visits: [{ what: 'Cheren, en la Ruta 10', map: 355, x: 475, y: 118, height: 6, walk: ['RIGHT', 3], scene: gone, gone: [0, 8] }] },
];
