// Las escenas de la página. Cada una es un clip y una foto con las dos partidas a la vez: la de Leo en la mitad izquierda y la
// de Ana en la derecha. Así las dos ventanas van siempre en el mismo instante y el navegador solo reproduce un vídeo.
import { clamp } from './math';

export const SIDES = ['leo', 'ana'] as const;
export type Side = (typeof SIDES)[number];

/** Lo que mide una pantalla de la consola, en sus píxeles. Las dos pantallas van una encima de la otra. */
export const SCREEN = { width: 256, height: 192 };

/** Los juegos de los que hay clips. El nombre que lleva su ventana, en texts.ts. */
export type Game = 'SoulSilver' | 'Platinum';

export interface Scene {
  /** Cuántas pantallas de la consola trae: solo la de arriba, o las dos. */
  screens: 1 | 2;
  /** De qué segundo del clip es su foto: el que mejor la cuenta sin moverse. */
  still: number;
  /** De qué juego es. Si el clip pasa por varios sitios, el de cada uno. */
  games: readonly Game[];
  /** En qué segundos corta el clip a otro sitio, con el principio y el final. */
  cuts?: readonly number[];
}

export const SCENES = {
  /** La portada y el cierre: Ciudad Olivo, Ciudad Corazón, Ciudad Iris, el puerto de Ciudad Puntaneva, Ciudad Trigal y Pueblo Aromaflor. */
  towns: {
    screens: 1,
    still: 0,
    games: ['SoulSilver', 'Platinum', 'SoulSilver', 'Platinum', 'SoulSilver', 'Platinum'],
    cuts: [0, 4.6, 9.2, 13.7, 17, 20.8, 25.4],
  },
  map: { screens: 1, still: 4, games: ['SoulSilver'] },
  challenge: { screens: 1, still: 6, games: ['Platinum'] },
  battle: { screens: 2, still: 0.8, games: ['Platinum'] },
  medal: { screens: 1, still: 4.5, games: ['SoulSilver'] },
} as const satisfies Record<string, Scene>;

export type SceneId = keyof typeof SCENES;
export const SCENE_IDS = Object.keys(SCENES) as SceneId[];

/** De qué juego es lo que se ve en ese segundo del clip. */
export function gameAt({ games, cuts = [0] }: Scene, time: number): Game {
  return games[
    clamp(
      cuts.findLastIndex((cut) => cut <= time),
      0,
      games.length - 1,
    )
  ];
}

/** Los capítulos de la historia, en orden: cada uno es una escena. */
export const CHAPTERS = ['map', 'challenge', 'battle', 'medal'] as const satisfies readonly SceneId[];
export type Chapter = (typeof CHAPTERS)[number];
