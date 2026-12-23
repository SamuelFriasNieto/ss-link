import type { TestData } from '../../testing/data';

// Los números salen de la propia ROM (`zone_event_release.narc`, `scr_seq_release.narc` y `trdata.narc`), con el juego en marcha para comprobarlos.
const calm = { before: false, after: false };
const appears = { before: false, after: true };
const gone = { before: true, after: false };
const both = { before: true, after: true };
const duo = { ausente: 'los combates en pareja de Diamante aún no están hechos (#274)' };

const CASES: Exclude<TestData['scenes'], { ausente: string }> = [
  { boss: 'entrenadores', trainers: [4], visits: [{ what: 'el joven Tonio, en la Ruta 203', map: 344, x: 201, y: 750, walk: ['RIGHT', 2], scene: gone }] },
  {
    boss: 'gym-roark',
    vars: [[16505, 1]],
    flags: [408, 442, 443],
    clear: [122, 424, 410],
    visits: [
      { what: 'el rival, ante el gimnasio de Ciudad Pirita', map: 45, x: 283, y: 759, scene: calm, gone: [3] },
      { what: 'Roco, en la mina', map: 199, x: 18, y: 30, scene: calm, gone: [0] },
      { what: 'el rival, al salir de Ciudad Pirita', map: 45, x: 264, y: 749, walk: ['LEFT', 3], scene: appears },
      { what: 'Serbal y los Galaxia, en Ciudad Jubileo', map: 3, x: 174, y: 745, walk: ['UP', 3], scene: appears, arrives: [16, 17, 18] },
    ],
  },
  { boss: 'gym-gardenia', clear: [575], visits: [{ what: 'Gardenia, en la entrada de su gimnasio', map: 67, x: 8, y: 6, scene: calm, gone: [1] }] },
  {
    boss: 'gym-maylene',
    vars: [[16509, 0], [16666, 0]],
    flags: [454],
    visits: [
      { what: 'Ciudad Rocavelo, sin pasar por el gimnasio', map: 132, x: 684, y: 613, open: true, scene: calm },
      { what: 'quien te pide ayuda, al salir del gimnasio', map: 132, x: 684, y: 612, enter: { map: 133, x: 12, y: 23 }, open: true, scene: appears, arrives: [6], ends: [16666, 2] },
    ],
  },
  {
    boss: 'gym-wake',
    // En Platino salta la escena del rival; aquí, nada.
    visits: [{ what: 'Ciudad Pradera, al salir del gimnasio', map: 120, x: 589, y: 828, enter: { map: 122, x: 13, y: 40 }, open: true, scene: calm }],
  },
  {
    boss: 'gym-fantina',
    vars: [[16593, 0], [16507, 2]],
    flags: [456, 549],
    visits: [
      { what: 'Ciudad Corazón, sin pasar por el gimnasio', map: 86, x: 499, y: 699, open: true, scene: calm },
      { what: 'Cintia, al salir del gimnasio', map: 86, x: 499, y: 698, enter: { map: 88, x: 9, y: 20 }, open: true, scene: appears, arrives: [19], ends: [16593, 2] },
    ],
  },
  {
    boss: 'gym-byron',
    vars: [[16504, 1]],
    flags: [464, 468, 469, 470],
    visits: [
      { what: 'Ciudad Canal, sin pasar por el gimnasio', map: 33, x: 39, y: 733, open: true, scene: calm },
      { what: 'el rival te cita en la biblioteca, al salir del gimnasio', map: 33, x: 39, y: 732, enter: { map: 35, x: 16, y: 25 }, open: true, scene: appears, ends: [16504, 3] },
    ],
  },
  {
    boss: 'gym-candice',
    vars: [[16509, 1], [16666, 2]],
    flags: [454],
    clear: [477],
    visits: [{ what: 'los Galaxia, en Ciudad Rocavelo', map: 132, x: 699, y: 600, scene: calm, gone: [7, 20, 25] }],
  },
  {
    boss: 'gym-volkner',
    clear: [354, 671, 599],
    visits: [
      { what: 'Fausto, ante el gimnasio de Ciudad Marina', map: 150, x: 846, y: 750, scene: calm, gone: [18] },
      { what: 'Lectro, en el Faro Tentación', map: 164, x: 6, y: 6, scene: calm, gone: [2] },
      // Yasmina espera desde que llegas: con la medalla da la MO07.
      { what: 'Yasmina, en Ciudad Marina', map: 150, x: 855, y: 745, walk: ['UP', 3], scene: both, ends: [16510, 2] },
    ],
  },
];

export const dp: TestData = {
  program: 'dp',
  continueFlag: 0x966, // la misma que en Platino: aparece en la Ruta 203
  VARS: 0xfb0,
  FLAGS: 0xfb0 + 288 * 2,
  NOWHERE: 0,
  linkRecord: { ausente: 'los combates entre jugadores de Diamante aún no están hechos (#275)' },
  clear: 0x964,
  maps: 559,
  samples: [3, 342, 411],
  storyBoss: { key: 'gym-roark' },
  scenes: CASES,
  // Pueblo Arena: delante de una criadora que no se mueve, y en medio del pueblo.
  dialogue: { map: 418, x: 183, y: 853 },
  outside: { map: 418, x: 189, y: 856 },
  grass: { ausente: 'los salvajes en pareja de Diamante aún no están hechos (#275)' },
  roles: {
    // El joven Tonio, en la Ruta 203: Bidoof y Zubat.
    approaching: { trainer: 4, map: 344, x: 201, y: 750, size: 2, walk: 'RIGHT' },
    single: duo,
    defeat: duo,
    boss: duo,
    companion: duo,
    secondCompanion: duo,
    league: duo,
    champion: duo,
  },
};
