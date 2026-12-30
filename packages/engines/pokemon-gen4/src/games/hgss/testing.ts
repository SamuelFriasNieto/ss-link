import type { TestData } from '../../testing/data';
/** Las mismas posiciones que `story.ts`, escritas aparte para no repetir sus errores. */
const VARS = 0xdf4;
const FLAGS = VARS + 368 * 2;
const GAME_CLEAR = 0x964;
/** Un mapa en el que ningún jefe espera: la Ruta 14. */
const NOWHERE = 22;

const calm = { before: false, after: false };
const gone = { before: true, after: false };
const appears = { before: false, after: true };

// Los sitios y los números salen de los datos de los mapas de github.com/pret/pokeheartgold.
const CASES: Exclude<TestData['scenes'], { ausente: string }> = [
  {
    boss: 'entrenadores',
    trainers: [51, 52],
    visits: [
      { what: 'el sabio Nicolás, en la Torre Bellsprout', map: 155, x: 20, y: 16, walk: ['UP', 1], scene: gone },
      { what: 'el sabio Edmundo, en la Torre Bellsprout', map: 155, x: 9, y: 27, walk: ['RIGHT', 1], scene: gone },
    ],
  },
  {
    boss: 'gym-clair',
    vars: [[0x410c, 3]],
    flags: [198],
    visits: [
      { what: 'Elm, en su laboratorio', map: 61, x: 4, y: 13, scene: appears, ends: [0x4079, 3] },
      { what: 'la Guarida Dragón, sin otra MT59', map: 253, x: 27, y: 16, walk: ['UP', 4], scene: calm },
    ],
  },
  {
    boss: 'rocket-well',
    vars: [[0x4080, 1]],
    clear: [415], // al llegar al pueblo, un Rocket corta el paso al pozo: tiene que irse
    visits: [
      { what: 'quien corta el paso al pozo', map: 74, x: 420, y: 464, scene: calm, gone: [0, 1], arrives: [5, 6, 7, 8] },
      { what: 'Protón, en el pozo', map: 177, x: 27, y: 4, talk: true, scene: gone, gone: [1, 2, 3, 4] },
      { what: 'César da las gracias en su casa', map: 164, x: 4, y: 7, scene: appears, ends: [0x4080, 4], with: 'B' },
      { what: 'el rival, a la salida de Pueblo Azalea', map: 74, x: 397, y: 463, walk: ['LEFT', 3], scene: appears },
    ],
  },
  {
    boss: 'rival-azalea',
    vars: [
      [0x4075, 1],
      [0x4080, 4],
    ],
    flags: [123],
    visits: [{ what: 'el rival, a la salida de Pueblo Azalea', map: 74, x: 397, y: 463, walk: ['LEFT', 3], scene: gone }],
  },
  {
    boss: 'rival-burned-tower',
    clear: [454],
    visits: [{ what: 'el rival, en la Torre Quemada', map: 7, x: 22, y: 21, walk: ['UP', 3], scene: gone, gone: [0] }],
  },
  {
    boss: 'rocket-hideout',
    vars: [[0x40a8, 1]],
    clear: [504, 498, 499, 488, 587, 589, 594],
    visits: [
      { what: 'Lance, en la tienda de Pueblo Caoba', map: 116, x: 5, y: 8, scene: gone, gone: [4, 5, 7, 8] },
      { what: 'los Rocket, en el segundo sótano', map: 248, x: 30, y: 21, walk: ['UP', 3], scene: gone, gone: [2, 3, 4], arrives: [0, 1] },
      {
        what: 'Lance, junto a los Electrode',
        map: 248,
        x: 30,
        y: 18,
        walk: ['RIGHT', 3],
        scene: { before: true, after: true },
        arrives: [0, 1],
        ends: [0x40ac, 9],
      },
    ],
  },
  { boss: 'rival-goldenrod-tunnel', visits: [{ what: 'el rival, en el Túnel Trigal', map: 201, x: 21, y: 5, walk: ['LEFT', 3], scene: gone }] },
  {
    boss: 'rocket-radio-tower',
    vars: [
      [0x4077, 4],
      [0x40f8, 2],
    ],
    flags: [2459, 0x2c1, 710],
    clear: [711, 449, 198],
    items: [
      [475, 475],
      [476, 476],
      [483, 482],
    ],
    visits: [
      { what: 'Ciudad Trigal', map: 76, x: 352, y: 370, open: true, scene: calm, gone: [10, 11, 12, 13, 18], arrives: [0, 1, 2, 3] },
      { what: 'el despacho del director', map: 189, x: 5, y: 15, scene: calm, gone: [1], arrives: [] },
      { what: 'Atlas, en el observatorio', map: 190, x: 8, y: 4, talk: true, scene: gone, gone: [0] },
      { what: 'la entrada de la torre', map: 112, x: 8, y: 14, scene: calm, arrives: [1, 2, 3, 4] },
    ],
  },
  {
    boss: 'kimono-girls',
    vars: [[0x410c, 4]],
    clear: [572, 576],
    items: [[474, 503]],
    visits: [
      { what: 'las chicas kimono, en su teatro', map: 86, x: 7, y: 15, scene: gone, gone: [4, 5, 7, 8, 10] },
      { what: 'su baile ante Lugia', map: 244, x: 16, y: 38, walk: ['UP', 3], scene: appears },
    ],
  },
  { boss: 'rival-victory-road', clear: [522], visits: [{ what: 'el rival, en la Calle Victoria', map: 179, x: 38, y: 23, walk: ['UP', 3], scene: gone }] },
  {
    boss: 'gym-misty', // con la pista de Suicune ya empezada en la Ruta 14
    flags: [GAME_CLEAR, 333],
    visits: [{ what: 'Suicune, en la Ruta 25', map: 29, x: 1415, y: 41, walk: ['RIGHT', 4], scene: appears, arrives: [12], ends: [0x4089, 2] }],
  },
  {
    boss: 'rival-mt-moon',
    clear: [604, 227],
    flags: [GAME_CLEAR],
    visits: [{ what: 'el rival, en el Mt. Moon', map: 107, x: 17, y: 8, scene: gone, gone: [0] }],
  },
  {
    boss: 'red',
    vars: [[0x4131, 0]],
    clear: [607],
    flags: [GAME_CLEAR, 766, 767, 768],
    visits: [
      { what: 'Rojo, en la cima', map: 465, x: 30, y: 12, talk: true, scene: gone, gone: [0] },
      { what: 'Oak y los iniciales de Kanto', map: 505, x: 8, y: 11, scene: appears, arrives: [4, 5, 6], ends: [0x4131, 2] },
    ],
  },
];

const COMPANIONS = {
  /**
   * Guarida Rocket B2F: Lance (675) a tu lado contra Atenea (479) y un recluta (499). Se llega desde el sur. Lance ya te
   * ha curado antes (`VAR_UNK_40A9` a 1 y la marca 0x1E5, que lo esconde): si no, salta esa escena al llegar.
   */
  guarida: { map: 248, x: 30, y: 20, walk: 'UP', facing: 0, variable: 0x40ac, value: 8, won: 9, before: [[0x40a9, 1]], flags: [0x1e5], trainers: [479, 499] },
  /** Guarida del Dragón: el rival a tu lado contra Lance (733) y Débora (734), camino del santuario. */
  dragon: { map: 253, x: 24, y: 42, walk: 'DOWN', facing: 1, variable: 0x40fc, value: 1, won: 2, before: [], flags: [], trainers: [733, 734] },
} as const;

export const hgss = {
  storyBoss: { key: 'gym-falkner' },
  clear: GAME_CLEAR,
  roles: {
    approaching: { trainer: 51, map: 155, x: 20, y: 17, size: 3 },
    single: { trainer: 8 },
    many: { trainer: 264 },
    defeat: { trainer: 260 },
    boss: { trainer: 20, hard: [16, 17, 396, 163], harder: [16, 17, 396, 163, 276, 198] },
    companion: COMPANIONS.guarida,
    secondCompanion: COMPANIONS.dragon,
    league: { map: 301, x: 6, y: 17, who: 'Mento', seat: 'league-will', flag: 0xe4, door: 0x211 },
    champion: { map: 305, x: 6, y: 27, who: 'Lance', seat: 'league-lance', hall: 306 },
  },
  program: 'hgss',
  VARS,
  FLAGS,
  NOWHERE,
  linkRecord: { first: 21 },
  scenes: CASES,
  dialogue: { map: 35, x: 540, y: 272 },
  outside: { map: 35, x: 524, y: 273 },
  grass: { map: 35, x: 524, y: 273 },
  saveTouch: { x: 129, y: 76 },
  maps: 540,
  samples: [35, 60, 156, 300],
} satisfies TestData;
