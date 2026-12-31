import type { TestData } from '../../testing/data';

// Los números salen de los datos de github.com/pret/pokeplatinum.
const calm = { before: false, after: false };
const appears = { before: false, after: true };
const gone = { before: true, after: false };

const CASES: Exclude<TestData['scenes'], { ausente: string }> = [
  { boss: 'entrenadores', trainers: [4], visits: [{ what: 'el joven Tonio, en la Ruta 203', map: 344, x: 201, y: 750, walk: ['RIGHT', 2], scene: gone }] },
  {
    boss: 'gym-roark',
    vars: [[0x4079, 1]],
    flags: [378, 412, 413],
    clear: [122, 394, 380],
    visits: [
      { what: 'el rival, ante el gimnasio de Ciudad Pirita', map: 45, x: 283, y: 759, scene: calm, gone: [3] },
      { what: 'Roco, en la mina', map: 199, x: 18, y: 30, scene: calm, gone: [0] },
      { what: 'el rival, al salir de Ciudad Pirita', map: 45, x: 264, y: 749, walk: ['LEFT', 3], scene: appears },
      { what: 'Serbal y los Galaxia, en Ciudad Jubileo', map: 3, x: 174, y: 745, walk: ['UP', 3], scene: appears, arrives: [16, 17, 18] },
    ],
  },
  {
    boss: 'gym-gardenia',
    flags: [508],
    clear: [536],
    visits: [
      { what: 'Gardenia, ante su gimnasio', map: 65, x: 313, y: 566, scene: calm, gone: [31] },
      { what: 'Gardenia, en el Bosque Vetusto', map: 203, x: 73, y: 36, scene: calm, arrives: [24] },
    ],
  },
  {
    boss: 'gym-fantina',
    flags: [519],
    visits: [{ what: 'el rival, en el paso a la Ruta 209', map: 110, x: 3, y: 7, walk: ['RIGHT', 3], scene: appears, arrives: [1] }],
  },
  {
    boss: 'gym-maylene',
    vars: [
      [0x40f5, 1],
      [0x411a, 0],
      [0x407d, 0],
    ],
    flags: [401, 424],
    visits: [
      { what: 'Ciudad Rocavelo, sin pasar por el gimnasio', map: 132, x: 684, y: 613, open: true, scene: calm },
      {
        what: 'quien te pide ayuda, al salir del gimnasio',
        map: 132,
        x: 684,
        y: 612,
        enter: { map: 133, x: 12, y: 28 },
        open: true,
        scene: appears,
        arrives: [6],
        ends: [0x411a, 2],
      },
    ],
  },
  {
    boss: 'gym-wake',
    // El rival, que espera ante el gimnasio, ya ha combatido y se ha ido.
    vars: [[0x407c, 2]],
    flags: [425],
    visits: [
      { what: 'Ciudad Pradera, sin pasar por el gimnasio', map: 120, x: 591, y: 830, open: true, scene: calm },
      {
        what: 'el rival y Mananti, al salir del gimnasio',
        map: 120,
        x: 589,
        y: 828,
        enter: { map: 122, x: 13, y: 40 },
        open: true,
        scene: appears,
        ends: [0x407c, 4],
      },
    ],
  },
  {
    boss: 'gym-byron',
    vars: [[0x4078, 1]],
    flags: [434, 716, 438, 439, 440],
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
        ends: [0x4078, 3],
      },
    ],
  },
  {
    boss: 'gym-candice',
    vars: [
      [0x40f5, 1],
      [0x411a, 2],
      [0x407d, 1],
    ],
    flags: [401],
    clear: [447],
    visits: [{ what: 'los Galaxia, en Ciudad Rocavelo', map: 132, x: 699, y: 600, scene: calm, gone: [7, 20, 24] }],
  },
  {
    boss: 'gym-volkner',
    clear: [354, 641, 569],
    visits: [
      { what: 'Fausto, ante el gimnasio de Ciudad Marina', map: 150, x: 846, y: 750, scene: calm, gone: [18] },
      { what: 'Lectro, en el Faro Tentación', map: 164, x: 6, y: 6, scene: calm, gone: [2] },
      { what: 'el rival, en Ciudad Marina', map: 150, x: 855, y: 745, walk: ['UP', 3], scene: appears },
    ],
  },
  {
    boss: 'rival-route-203',
    clear: [379],
    visits: [{ what: 'el rival, en la Ruta 203', map: 344, x: 194, y: 758, walk: ['RIGHT', 3], scene: gone, gone: [5] }],
  },
  {
    // Quien llega sin haber pisado el edificio: con su guardia en la puerta y otro dentro.
    boss: 'mars-windworks',
    vars: [
      [16591, 0],
      [16670, 0],
    ],
    flags: [383, 505, 506],
    clear: [418, 421, 504, 398, 420],
    visits: [
      { what: 'los Galaxia, en la central del Valle Eólico', map: 201, x: 12, y: 14, scene: gone, gone: [1, 3, 4, 6, 7], arrives: [5] },
      { what: 'la puerta de la central', map: 200, x: 243, y: 658, scene: calm, gone: [0] },
      { what: 'los Galaxia que cortan la Ruta 205', map: 347, x: 217, y: 655, walk: ['UP', 2], scene: gone, gone: [12, 13], arrives: [31] },
    ],
  },
  {
    boss: 'mars-windworks',
    vars: [
      [16591, 1],
      [16670, 0],
    ],
    flags: [383, 505, 506, 398, 420],
    clear: [418, 421, 504],
    visits: [{ what: 'Venus, en la central del Valle Eólico', map: 201, x: 17, y: 7, walk: ['RIGHT', 3], scene: gone, gone: [1] }],
  },
  {
    boss: 'jupiter-eterna',
    vars: [[16669, 0]],
    flags: [402, 510, 512, 443, 384],
    clear: [509, 511, 450],
    visits: [
      { what: 'Ceres, en lo alto del edificio Galaxia', map: 75, x: 14, y: 7, talk: true, scene: gone, gone: [0, 1, 2, 3] },
      { what: 'Handsome, al entrar en el edificio Galaxia', map: 72, x: 11, y: 13, scene: gone, gone: [0, 1, 2, 3] },
      { what: 'Cintia y su Huevo, en Ciudad Vetusta', map: 65, x: 306, y: 542, walk: ['RIGHT', 3], scene: appears, arrives: [] },
    ],
  },
  {
    boss: 'rival-hearthome',
    clear: [519],
    visits: [{ what: 'el rival, en el paso a la Ruta 209', map: 110, x: 3, y: 7, walk: ['RIGHT', 3], scene: gone, gone: [1] }],
  },
  {
    boss: 'rival-pastoria',
    flags: [425],
    visits: [{ what: 'el rival, ante el gimnasio de Ciudad Pradera', map: 120, x: 589, y: 830, walk: ['UP', 2], scene: gone }],
  },
  {
    boss: 'cyrus-celestic',
    vars: [
      [16625, 0],
      [16500, 0],
    ],
    flags: [431, 445, 553, 667],
    clear: [167, 428],
    visits: [
      // Dado, la pintura solo dice lo que se ve: la escena acaba sin combate.
      { what: 'la pintura de las ruinas', map: 449, x: 9, y: 3, talk: true, scene: { before: true, after: true }, ends: [16500, 1] },
      { what: 'Pueblo Caelestis, sin pasar por las ruinas', map: 442, x: 463, y: 524, scene: calm, gone: [3] },
      { what: 'la anciana, en Pueblo Caelestis', map: 442, x: 464, y: 540, walk: ['UP', 3], scene: gone },
      { what: 'Cintia, al salir de las ruinas', map: 442, x: 463, y: 522, enter: { map: 449, x: 10, y: 18 }, scene: appears, arrives: [4], ends: [16500, 2] },
    ],
  },
  {
    boss: 'rival-canalave',
    vars: [[16504, 0]],
    flags: [434],
    visits: [{ what: 'el rival, en el puente de Ciudad Canal', map: 33, x: 45, y: 724, walk: ['RIGHT', 3], scene: gone }],
  },
  {
    boss: 'saturn-valor',
    clear: [444],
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
    flags: [442],
    clear: [448, 652, 653, 666, 441],
    visits: [
      { what: 'Serbal pide ayuda, en el Lago Veraz', map: 312, x: 46, y: 52, scene: gone, gone: [0, 1, 2, 3, 7, 8] },
      { what: 'el rival y Ceres, en el Lago Agudeza', map: 318, x: 14, y: 49, scene: appears, arrives: [1], ends: [16595, 2] },
      { what: 'los Galaxia que cortan el Monte Corona', map: 218, x: 14, y: 13, scene: calm, gone: [16, 17] },
    ],
  },
  {
    boss: 'mars-verity',
    vars: [
      [16535, 1],
      [16595, 0],
    ],
    flags: [442],
    clear: [448, 652, 653, 666],
    visits: [{ what: 'Venus, en el Lago Veraz', map: 312, x: 55, y: 39, talk: true, scene: gone, gone: [7] }],
  },
  { boss: 'cyrus-hq', clear: [446], visits: [{ what: 'Helio, en la Base Galaxia', map: 308, x: 8, y: 13, walk: ['UP', 3], scene: gone, gone: [0] }] },
  {
    boss: 'saturn-hq',
    vars: [
      [16653, 0],
      [16553, 0],
    ],
    flags: [661, 386, 671],
    clear: [173, 565, 566, 567, 670, 352],
    visits: [
      // Dado, no hay nadie delante del botón, y el juego dice que ya está pulsado.
      {
        what: 'Saturno, en la sala de control',
        map: 494,
        x: 8,
        y: 7,
        talk: true,
        scene: { before: true, after: true },
        ends: [16553, 1],
        gone: [0, 1, 2, 3],
        arrives: [4],
      },
      {
        what: 'Handsome y el paso abierto, en el Monte Corona',
        map: 208,
        x: 9,
        y: 25,
        walk: ['RIGHT', 3],
        scene: appears,
        gone: [4],
        arrives: [6, 7],
        ends: [16553, 2],
      },
      { what: 'la recluta del Monte Corona', map: 218, x: 19, y: 44, scene: calm, arrives: [15] },
    ],
  },
  { boss: 'rival-league', flags: [541], visits: [{ what: 'el rival, en la entrada de la Liga', map: 175, x: 11, y: 6, walk: ['UP', 3], scene: gone }] },
  {
    boss: 'volkner-flint',
    vars: [[16542, 0]],
    flags: [483],
    clear: [482, 467, 468, 660],
    visits: [
      { what: 'Lectro y Fausto, en la Zona de Combate', map: 188, x: 654, y: 432, scene: gone, gone: [7, 8, 24, 25, 27, 28, 29, 30, 31], arrives: [22, 23] },
    ],
  },
  {
    boss: 'mars-jupiter-stark',
    clear: [559],
    visits: [{ what: 'Venus y Ceres, en la Montaña Dura', map: 263, x: 20, y: 27, scene: gone, gone: [0, 4, 14, 15, 16] }],
  },
];

export const pt: TestData = {
  program: 'pt',
  continueFlag: 0x966, // FLAG_COMMUNICATION_CLUB_ACCESSIBLE
  VARS: 0xdc0,
  FLAGS: 0xdc0 + 288 * 2,
  NOWHERE: 0,
  linkRecord: { first: 20 },
  clear: 0x964,
  maps: 593,
  samples: [3, 411],
  storyBoss: { key: 'gym-roark' },
  scenes: CASES,
  // Pueblo Arena: delante de una criadora que no se mueve, y en medio del pueblo.
  dialogue: { map: 418, x: 183, y: 853 },
  outside: { map: 418, x: 189, y: 856 },
  // Ruta 201.
  grass: { map: 342, x: 146, y: 854 },
  roles: {
    // El joven Michael (Tonio en español), en la Ruta 203: Kricketot y Zubat.
    approaching: { trainer: 4, map: 344, x: 201, y: 750, size: 2, walk: 'RIGHT' },
    // El joven Tristan, con un Starly.
    single: { trainer: 1 },
    many: { trainer: 476 },
    // Cintia, en la Liga.
    defeat: { trainer: 267 },
    // Roco: Geodude, Onix y Cranidos, y de más, Aerodactyl, Nosepass y Larvitar.
    boss: { trainer: 246, hard: [74, 95, 408, 142, 299], harder: [74, 95, 408, 142, 299, 246] },
    // Ciudad Jubileo: Maya o León, a tu lado, contra los dos reclutas que molestan a Serbal.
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
      clear: [378, 412, 413],
      trainers: [414, 415],
    },
    // Ciudad Rocavelo: los mismos, ante el almacén de los Galaxia. Al ganar, el guion te lleva dentro.
    secondCompanion: {
      map: 132,
      x: 695,
      y: 596,
      walk: 'RIGHT',
      facing: 3,
      variable: 16671,
      value: 0,
      won: 2,
      before: [[16666, 2]],
      flags: [650],
      clear: [424, 447],
      ends: 143,
      trainers: [848, 849],
    },
    // Alecrán: al entrar, la escena sube dos casillas, hasta él.
    league: { map: 177, x: 8, y: 8, who: 'Alecrán', seat: 'league-aaron', flag: 176, door: 646 },
    // Cintia reta sola al entrar en su sala (185): se llega desde el ascensor. Entre ella y el Salón hay un pasillo (186).
    champion: { map: 184, x: 4, y: 4, who: 'Cintia', seat: 'league-cynthia', hall: 187 },
  },
};
