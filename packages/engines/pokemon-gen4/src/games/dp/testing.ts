import type { TestData } from '../../testing/data';

// Los números salen de la propia ROM (`zone_event_release.narc`, `scr_seq_release.narc` y `trdata.narc`), con el juego en marcha para comprobarlos.
const calm = { before: false, after: false };
const appears = { before: false, after: true };
const gone = { before: true, after: false };
const both = { before: true, after: true };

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
    vars: [
      [16509, 0],
      [16666, 0],
    ],
    flags: [454],
    visits: [
      { what: 'Ciudad Rocavelo, sin pasar por el gimnasio', map: 132, x: 684, y: 613, open: true, scene: calm },
      {
        what: 'quien te pide ayuda, al salir del gimnasio',
        map: 132,
        x: 684,
        y: 612,
        enter: { map: 133, x: 12, y: 23 },
        open: true,
        scene: appears,
        arrives: [6],
        ends: [16666, 2],
      },
    ],
  },
  {
    boss: 'gym-wake',
    // En Platino salta la escena del rival; aquí, nada.
    visits: [{ what: 'Ciudad Pradera, al salir del gimnasio', map: 120, x: 589, y: 828, enter: { map: 122, x: 13, y: 40 }, open: true, scene: calm }],
  },
  {
    boss: 'gym-fantina',
    vars: [
      [16593, 0],
      [16507, 2],
    ],
    flags: [456, 549],
    visits: [
      { what: 'Ciudad Corazón, sin pasar por el gimnasio', map: 86, x: 499, y: 699, open: true, scene: calm },
      {
        what: 'Cintia, al salir del gimnasio',
        map: 86,
        x: 499,
        y: 698,
        enter: { map: 88, x: 9, y: 20 },
        open: true,
        scene: appears,
        arrives: [19],
        ends: [16593, 2],
      },
    ],
  },
  {
    boss: 'gym-byron',
    vars: [[16504, 1]],
    flags: [464, 468, 469, 470],
    visits: [
      { what: 'Ciudad Canal, sin pasar por el gimnasio', map: 33, x: 39, y: 733, open: true, scene: calm },
      {
        what: 'el rival te cita en la biblioteca, al salir del gimnasio',
        map: 33,
        x: 39,
        y: 732,
        enter: { map: 35, x: 16, y: 25 },
        open: true,
        scene: appears,
        ends: [16504, 3],
      },
    ],
  },
  {
    boss: 'gym-candice',
    vars: [
      [16509, 1],
      [16666, 2],
    ],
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
  {
    boss: 'rival-route-203',
    clear: [409],
    visits: [{ what: 'el rival, en la Ruta 203', map: 344, x: 194, y: 758, walk: ['RIGHT', 3], scene: gone, gone: [5] }],
  },
  {
    // Quien llega sin haber pisado el edificio: con su guardia en la puerta y otro dentro.
    boss: 'mars-windworks',
    vars: [[16591, 0]],
    flags: [535],
    clear: [428, 448, 450, 451, 534],
    visits: [
      { what: 'los Galaxia, en la central del Valle Eólico', map: 201, x: 12, y: 14, scene: gone, gone: [1, 3, 4, 6], arrives: [5] },
      { what: 'la puerta de la central', map: 200, x: 243, y: 658, scene: calm, gone: [0] },
      { what: 'los Galaxia que cortan la Ruta 205', map: 347, x: 217, y: 655, walk: ['UP', 2], scene: gone, gone: [12, 13, 18] },
    ],
  },
  {
    boss: 'mars-windworks',
    vars: [[16591, 1]],
    flags: [428, 450, 535],
    clear: [448, 451, 534],
    visits: [{ what: 'Venus, en la central del Valle Eólico', map: 201, x: 17, y: 7, walk: ['RIGHT', 3], scene: gone, gone: [1] }],
  },
  {
    boss: 'jupiter-eterna',
    vars: [
      [16660, 1],
      [16667, 0],
    ],
    flags: [432, 540, 542],
    clear: [539, 541],
    visits: [
      { what: 'Ceres, en lo alto del edificio Galaxia', map: 75, x: 11, y: 9, talk: true, scene: gone, gone: [0, 1, 2, 3] },
      { what: 'los Galaxia, en la planta baja', map: 72, x: 11, y: 11, scene: calm, gone: [0, 1, 2, 3] },
      // El otro recluta comparte número (4) con un cartel.
      { what: 'los Galaxia, en Ciudad Vetusta', map: 65, x: 305, y: 532, scene: calm, gone: [3, 23] },
      { what: 'el dueño de la tienda de bicis', map: 71, x: 5, y: 9, scene: calm, arrives: [0, 2] },
    ],
  },
  {
    boss: 'rival-hearthome',
    clear: [549],
    visits: [{ what: 'el rival, en Ciudad Corazón', map: 86, x: 486, y: 720, walk: ['UP', 3], scene: gone, gone: [23] }],
  },
  {
    boss: 'rival-pastoria',
    flags: [455],
    clear: [554],
    visits: [{ what: 'el recluta que trae al rival, en Ciudad Pradera', map: 120, x: 637, y: 813, talk: true, scene: gone, gone: [21] }],
  },
  {
    boss: 'rival-canalave',
    clear: [464],
    visits: [{ what: 'el rival, en el puente de Ciudad Canal', map: 33, x: 45, y: 724, walk: ['RIGHT', 3], scene: gone, gone: [11] }],
  },
  {
    boss: 'saturn-valor',
    clear: [474],
    visits: [
      { what: 'Saturno, en la Caverna Valor', map: 316, x: 14, y: 20, talk: true, scene: gone, gone: [1] },
      { what: 'los Galaxia, en el Lago Valor', map: 314, x: 50, y: 11, scene: calm, gone: [0, 1, 2] },
    ],
  },
  {
    boss: 'mars-verity',
    vars: [
      [16535, 0],
      [16595, 0],
    ],
    flags: [472, 594],
    clear: [471, 478, 682, 683],
    visits: [
      { what: 'Serbal pide ayuda, en el Lago Veraz', map: 312, x: 46, y: 52, scene: gone, gone: [0, 1, 2, 3, 7, 8] },
      { what: 'el rival y Ceres, en el Lago Agudeza', map: 318, x: 14, y: 49, scene: appears, arrives: [1], ends: [16595, 2] },
      { what: 'los Galaxia, a la entrada del Lago Agudeza', map: 340, x: 310, y: 244, scene: calm, arrives: [1, 2] },
    ],
  },
  {
    boss: 'mars-verity',
    vars: [
      [16535, 1],
      [16595, 0],
    ],
    flags: [472, 594],
    clear: [478, 682, 683],
    visits: [{ what: 'Venus, en el Lago Veraz', map: 312, x: 55, y: 39, talk: true, scene: gone, gone: [7] }],
  },
  { boss: 'cyrus-hq', clear: [476], visits: [{ what: 'Helio, en la Base Galaxia', map: 308, x: 8, y: 13, walk: ['UP', 3], scene: gone, gone: [0] }] },
  {
    boss: 'saturn-hq',
    vars: [[16653, 0]],
    flags: [691],
    clear: [173, 595, 596, 597],
    visits: [
      // Dado, no hay nadie delante del botón, y el juego dice que ya está pulsado.
      { what: 'Saturno, en la sala de control', map: 494, x: 8, y: 7, talk: true, scene: both, gone: [0, 1, 2, 3] },
      { what: 'los Galaxia, en la planta baja de la base', map: 305, x: 29, y: 20, scene: calm, gone: [3, 4] },
      { what: 'el paso abierto, en el Monte Corona', map: 208, x: 9, y: 25, scene: calm, gone: [4] },
      { what: 'la recluta del Monte Corona', map: 218, x: 19, y: 44, scene: calm, arrives: [15] },
    ],
  },
  {
    boss: 'cyrus-spear-pillar',
    flags: [483, 484, 485, 486, 492, 493, 494],
    clear: [190, 482, 487, 488],
    visits: [
      { what: 'Helio, en la Columna Lanza', map: 220, x: 31, y: 37, walk: ['UP', 3], scene: gone, gone: [1, 2, 4], arrives: [7, 8] },
      // Quien llega de fuera cruza la fila que no deja irse: es lo mismo que pasa al volver tras perder.
      { what: 'Serbal, que pide que sigas', map: 220, x: 31, y: 33, walk: ['UP', 2], scene: appears, ends: [16536, 3] },
      { what: 'Dialga, que espera', map: 220, x: 31, y: 27, walk: ['UP', 2], scene: appears, ends: [16536, 3] },
    ],
  },
  { boss: 'rival-league', flags: [571], visits: [{ what: 'el rival, en la entrada de la Liga', map: 175, x: 11, y: 6, walk: ['UP', 3], scene: gone }] },
];

export const dp: TestData = {
  program: 'dp',
  continueFlag: 0x966, // la misma que en Platino: aparece en la Ruta 203
  VARS: 0xfb0,
  FLAGS: 0xfb0 + 288 * 2,
  NOWHERE: 0,
  linkRecord: { first: 20 },
  clear: 0x964,
  maps: 559,
  samples: [3, 342, 411],
  storyBoss: { key: 'gym-roark' },
  scenes: CASES,
  // Pueblo Arena: delante de una criadora que no se mueve, y en medio del pueblo.
  dialogue: { map: 418, x: 183, y: 853 },
  outside: { map: 418, x: 189, y: 856 },
  grass: { map: 342, x: 146, y: 854 },
  roles: {
    // El joven Tonio, en la Ruta 203: Bidoof y Zubat.
    approaching: { trainer: 4, map: 344, x: 201, y: 750, size: 2, walk: 'RIGHT' },
    // El joven Teo, con un Starly.
    single: { trainer: 1 },
    many: { trainer: 476 },
    // Cintia, en la Liga.
    defeat: { trainer: 267 },
    // El rival de la Ruta 203, con Turtwig: Starly y Turtwig, y de más, Buizel, Ponyta, Heracross y Munchlax.
    boss: { trainer: 247, hard: [396, 387, 418, 77], harder: [396, 387, 418, 77, 214, 446] },
    // Ciudad Jubileo: Maya o León, a tu lado, contra los dos reclutas que molestan a Serbal.
    // La 531 enseña a los payasos: el guion los quita, y sin ellos se queda parado (en el juego salen tras la Escuela de Entrenadores).
    companion: {
      map: 3,
      x: 174,
      y: 745,
      walk: 'UP',
      facing: 0,
      variable: 16503,
      value: 3,
      won: 4,
      before: [],
      flags: [],
      clear: [408, 442, 443, 531],
      trainers: [414, 415],
    },
    // Ciudad Rocavelo: los mismos, que esperan a que les hables ante el almacén de los Galaxia. Aquí no hay variable: el guion pone una marca.
    secondCompanion: {
      map: 132,
      x: 695,
      y: 596,
      walk: 'RIGHT',
      facing: 3,
      flag: 257,
      value: 0,
      won: 1,
      before: [[16666, 2]],
      flags: [],
      clear: [454, 477],
      trainers: [848, 849],
    },
    // Alecrán: al entrar, la escena sube dos casillas, hasta él.
    league: { map: 177, x: 8, y: 8, who: 'Alecrán', seat: 'league-aaron', flag: 176, door: 676 },
    // Cintia reta sola al entrar en su sala (185): se llega desde el ascensor. Entre ella y el Salón hay un pasillo (186).
    champion: { map: 184, x: 4, y: 4, who: 'Cintia', seat: 'league-cynthia', hall: 187 },
  },
};
