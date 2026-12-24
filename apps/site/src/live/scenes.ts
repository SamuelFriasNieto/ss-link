// Las escenas de la página. Cada una es un clip y una foto con las dos partidas a la vez: la de Leo en la mitad izquierda y la
// de Ana en la derecha. Así las dos ventanas van siempre en el mismo instante y el navegador solo reproduce un vídeo.

export const SIDES = ['leo', 'ana'] as const;
export type Side = (typeof SIDES)[number];

/** Lo que mide una pantalla de la consola, en sus píxeles. Las dos pantallas van una encima de la otra. */
export const SCREEN = { width: 256, height: 192 };

export interface Scene {
  /** Cuántas pantallas de la consola trae: solo la de arriba, o las dos. */
  screens: 1 | 2;
  /** De qué segundo del clip es su foto: el que mejor la cuenta sin moverse. */
  still: number;
  /** En qué segundos corta el clip a otro sitio. */
  cuts?: readonly number[];
}

export const SCENES = {
  /** La portada y el cierre: cinco pueblos. */
  towns: { screens: 1, still: 0, cuts: [0, 6.8, 11.3, 16.4, 21.5, 26.6] },
  map: { screens: 1, still: 4 },
  challenge: { screens: 1, still: 5 },
  battle: { screens: 2, still: 0.8 },
  medal: { screens: 1, still: 4.5 },
} as const satisfies Record<string, Scene>;

export type SceneId = keyof typeof SCENES;
export const SCENE_IDS = Object.keys(SCENES) as SceneId[];

/** Los capítulos de la historia, en orden: cada uno es una escena. */
export const CHAPTERS = ['map', 'challenge', 'battle', 'medal'] as const satisfies readonly SceneId[];
export type Chapter = (typeof CHAPTERS)[number];
