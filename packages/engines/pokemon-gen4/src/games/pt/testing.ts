import type { TestData } from '../../testing/data';

const NO_BATTLE = { ausente: 'de los combates de Platino aún solo se lee' };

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
    vars: [[0x40f5, 1], [0x411a, 0], [0x407d, 0]],
    flags: [401, 424],
    visits: [
      { what: 'Ciudad Rocavelo, sin pasar por el gimnasio', map: 132, x: 684, y: 613, open: true, scene: calm },
      { what: 'quien te pide ayuda, al salir del gimnasio', map: 132, x: 684, y: 612, enter: { map: 133, x: 12, y: 28 }, open: true, scene: appears, arrives: [6], ends: [0x411a, 2] },
    ],
  },
  {
    boss: 'gym-wake',
    // El rival, que espera ante el gimnasio, ya ha combatido y se ha ido.
    vars: [[0x407c, 2]],
    flags: [425],
    visits: [
      { what: 'Ciudad Pradera, sin pasar por el gimnasio', map: 120, x: 591, y: 830, open: true, scene: calm },
      { what: 'el rival y Mananti, al salir del gimnasio', map: 120, x: 589, y: 828, enter: { map: 122, x: 13, y: 40 }, open: true, scene: appears, ends: [0x407c, 4] },
    ],
  },
  {
    boss: 'gym-byron',
    vars: [[0x4078, 1]],
    flags: [434, 716, 438, 439, 440],
    visits: [
      { what: 'Ciudad Canal, sin pasar por el gimnasio', map: 33, x: 39, y: 733, open: true, scene: calm },
      { what: 'el rival te cita en la biblioteca, al salir del gimnasio', map: 33, x: 39, y: 732, enter: { map: 35, x: 16, y: 25 }, open: true, scene: appears, ends: [0x4078, 3] },
    ],
  },
  {
    boss: 'gym-candice',
    vars: [[0x40f5, 1], [0x411a, 2], [0x407d, 1]],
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
];

export const pt: TestData = {
  program: 'pt',
  continueFlag: 0x966, // FLAG_COMMUNICATION_CLUB_ACCESSIBLE
  VARS: 0xdc0,
  FLAGS: 0xdc0 + 288 * 2,
  NOWHERE: 0,
  clear: 0x964,
  maps: 593,
  samples: [3, 411],
  storyBoss: { key: 'gym-roark' },
  scenes: CASES,
  // Pueblo Arena: delante de una criadora que no se mueve, y en medio del pueblo.
  dialogue: { map: 418, x: 183, y: 853 },
  outside: { map: 418, x: 189, y: 856 },
  roles: {
    // El joven Michael (Tonio en español), en la Ruta 203: Kricketot y Zubat.
    approaching: { trainer: 4, map: 344, x: 201, y: 750, size: 2, walk: 'RIGHT' },
    single: NO_BATTLE,
    defeat: NO_BATTLE,
    boss: NO_BATTLE,
    companion: NO_BATTLE,
    secondCompanion: NO_BATTLE,
    league: NO_BATTLE,
    champion: NO_BATTLE,
  },
};
