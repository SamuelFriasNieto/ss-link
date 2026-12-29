// Los jefes de X e Y y lo que el juego hace al vencerlos (ADR 0030 y 0053). Es dato del juego, igual en los dos: sale de sus
// guiones (`script.ts`). Va en el orden de la historia, que es en el que se dan. Los mapas de `awayFrom` son donde está el
// jefe, donde hay alguien que viene o se va con lo que cambia y donde salta una escena que deja lista. Las claves viajan a la
// pareja: no cambian. De dónde sale cada fila, en la investigación:
// https://github.com/SamuelFriasNieto/ss-link/blob/research/issue-452/docs/research/xy-historia.md
//
// No están (ADR 0053): los combates que siguen aunque pierdas, Corelia en lo alto de la Torre Maestra (da el Mega-Aro, y a
// Lucario), el último combate con Lysson (lleva al legendario de cada juego), la Liga y lo de después, y los reclutas y los
// comandantes del Team Flare, que cada uno gana los suyos.
import type { BossData } from '@ss-link/family-pokemon';
import type { StoryTexts } from '../texts';

export type BossTable = BossData<StoryTexts>;

/** La variable que dice hasta dónde se ha llegado en cada sitio. */
const VAR = {
  santalune: 16610, santaluneGym: 16634, route5: 16509, geosengeGate: 16544, geosenge: 16543, tower: 16542, shalour: 16535, coumarine: 16524, route13: 16533,
  monorail: 16632, powerPlant: 16529, powerPlantExit: 16532, prismTower: 16578, prismPlaza: 16581, route14: 16545, laverreGym: 16627, laverre: 16547,
  factoryDoor: 16548, factoryHall: 16549, factoryLift: 16550, factory: 16551, factoryTown: 16589, factoryGate: 16603, frostCavern: 16553, frostCavernDoor: 16552,
  dendemille: 16554, anistar: 16555, labs: 16566, labsHall: 16569, labsScientists: 16571, labsMable: 16572, labsXerosic: 16568, hideout: 16584, labsLift: 16570,
  couriway: 16564, route19: 16574, snowbelle: 16565, victoryRoad: 16601,
};

// prettier-ignore
export const BOSSES: readonly BossTable[] = [
  {
    key: 'gym-viola',
    badge: { bit: 0, name: 'bug' },
    tm: { item: 410 /* MT83 */ },
    gym: [39, 40, 48],
    set: [617],
    clear: [717],
    vars: [[VAR.santalune, 1], [VAR.santaluneGym, 1]],
    awayFrom: [55, 56],
  },
  {
    key: 'tierno-route-5',
    ready: [{ var: VAR.route5, min: 1 }],
    done: { var: VAR.route5, min: 2 },
    vars: [[VAR.route5, 2]],
    bonus: [{ item: 94, quantity: 3, name: 'honey' }],
    awayFrom: [262],
  },
  {
    key: 'gym-grant',
    badge: { bit: 1, name: 'cliff' },
    tm: { item: 366 /* MT39 */ },
    gym: [63, 64, 105, 106],
    clear: [676, 867],
    vars: [[VAR.geosengeGate, 1], [VAR.geosenge, 1]],
    awayFrom: [21, 160, 268],
  },
  {
    key: 'korrina-geosenge',
    ready: [{ var: VAR.geosenge, min: 3 }],
    done: { var: VAR.geosenge, min: 4 },
    set: [714],
    vars: [[VAR.geosenge, 4]],
    awayFrom: [21],
  },
  {
    // Serena o Kalm, según el jugador, y con un equipo u otro según el inicial. En todos sus combates deja lo mismo.
    key: 'rival-tower-of-mastery',
    ready: [{ var: VAR.tower, min: 6 }],
    done: { var: VAR.tower, min: 7 },
    set: [673, 674, 698, 700, 798],
    vars: [[VAR.tower, 7]],
    awayFrom: [172, 181],
  },
  {
    // Después sube a la Torre Maestra, donde da el Mega-Aro: eso lo hace cada uno en su partida.
    key: 'gym-korrina',
    ready: [{ var: VAR.tower, min: 7 }],
    badge: { bit: 2, name: 'rumble' },
    tm: { item: 692 /* MT98 */ },
    gym: [83, 84, 146, 147],
    set: [702],
    vars: [[VAR.tower, 8], [VAR.shalour, 7]],
    awayFrom: [172, 175, 181],
  },
  {
    // Con la Torre Maestra hecha y Surf en la mochila.
    key: 'rival-coumarine',
    ready: [{ var: VAR.shalour, min: 8 }],
    done: { var: VAR.coumarine, min: 1 },
    set: [646],
    vars: [[VAR.coumarine, 1]],
    awayFrom: [188],
  },
  {
    key: 'gym-ramos',
    ready: [{ var: VAR.coumarine, min: 1 }],
    badge: { bit: 3, name: 'plant' },
    tm: { item: 413 /* MT86 */ },
    gym: [121, 122, 123, 124],
    clear: [711, 2689],
    vars: [[VAR.coumarine, 2], [VAR.route13, 1], [VAR.monorail, 1]],
    awayFrom: [188, 189, 191, 272],
  },
  {
    key: 'aliana-power-plant',
    ready: [{ var: VAR.powerPlant, min: 2 }],
    done: { var: VAR.powerPlant, min: 3 },
    set: [425, 649, 650, 652, 712],
    vars: [[VAR.powerPlant, 3], [VAR.powerPlantExit, 1], [VAR.route13, 3]],
    bonus: [{ item: 23, quantity: 2, name: 'fullRestores' }],
    awayFrom: [189, 272, 336, 337, 338],
  },
  {
    // Con las preguntas de cada planta a medias no se da: la variable de la torre dice por cuál se va.
    key: 'gym-clemont',
    ready: [{ var: VAR.prismPlaza, min: 2 }],
    badge: { bit: 4, name: 'voltage' },
    tm: { item: 351 /* MT24 */ },
    vars: [[VAR.prismTower, 10]],
    exit: { map: 77, place: 'prismTower', leader: 23, vars: [[VAR.prismPlaza, 3]] },
    awayFrom: [77, 78, 79, 80, 81, 82],
  },
  {
    key: 'rival-route-14',
    ready: [{ var: VAR.route14, min: 1 }],
    done: { var: VAR.route14, min: 2 },
    set: [692, 693, 694, 695, 774, 2693],
    vars: [[VAR.route14, 2]],
    awayFrom: [93, 273, 274],
  },
  {
    key: 'gym-valerie',
    ready: [{ var: VAR.route14, min: 5 }],
    badge: { bit: 5, name: 'fairy' },
    tm: { item: 693 /* MT99 */ },
    gym: [243, 245, 248, 250],
    set: [692],
    clear: [2690],
    vars: [[VAR.laverreGym, 1]],
    exit: { map: 203, place: 'laverreGym', leader: 24, clear: [718, 720], vars: [[VAR.laverre, 1]] },
    awayFrom: [203, 273],
  },
  {
    // Caléndula y Begonia, con el rival al lado. De la Master Ball y la Maxipepita dan una a elegir, y luego la otra.
    key: 'poke-ball-factory',
    ready: [{ var: VAR.factory, min: 2 }],
    done: { var: VAR.factory, min: 3 },
    set: [722, 723, 724, 725, 729, 730, 731, 732, 738],
    clear: [737],
    vars: [[VAR.factoryDoor, 2], [VAR.factoryHall, 3], [VAR.factoryLift, 1], [VAR.factory, 3], [VAR.factoryTown, 1], [VAR.factoryGate, 1]],
    bonus: [{ item: 1, name: 'masterBall' }, { item: 581, name: 'bigNugget' }],
    awayFrom: [200, 201, 309, 310, 311, 312],
  },
  {
    key: 'mable-frost-cavern',
    ready: [{ var: VAR.frostCavern, min: 1 }],
    done: { var: VAR.frostCavern, min: 2 },
    set: [739, 740, 742, 744],
    clear: [745, 746, 2691],
    vars: [[VAR.frostCavern, 2], [VAR.frostCavernDoor, 3], [VAR.dendemille, 1]],
    awayFrom: [278, 313, 316],
  },
  {
    key: 'rival-anistar',
    ready: [{ var: VAR.anistar, min: 1 }],
    done: { var: VAR.anistar, min: 2 },
    set: [748],
    vars: [[VAR.anistar, 2]],
    awayFrom: [211],
  },
  {
    // Al salir, el mensaje de Lysson: hasta entonces la historia no sigue.
    key: 'gym-olympia',
    ready: [{ var: VAR.anistar, min: 2 }],
    badge: { bit: 6, name: 'psychic' },
    tm: { item: 331 /* MT04 */ },
    gym: [170, 171, 172, 173, 365, 366, 373, 374, 375],
    set: [2688],
    clear: [1032],
    exit: { map: 215, place: 'anistarGym', leader: 25, clear: [748], vars: [[VAR.anistar, 3]] },
    awayFrom: [211, 215],
  },
  {
    key: 'lysandre-labs',
    ready: [{ var: VAR.labs, min: 3 }],
    done: { var: VAR.labsHall, min: 1 },
    set: [781],
    vars: [[VAR.labsHall, 1]],
    awayFrom: [96],
  },
  {
    key: 'aliana-labs',
    ready: [{ var: VAR.labsHall, min: 1 }],
    done: { var: VAR.labsHall, min: 2 },
    vars: [[VAR.labsHall, 2]],
    awayFrom: [96],
  },
  {
    key: 'celosia-bryony-labs',
    ready: [{ var: VAR.labs, min: 3 }],
    done: { var: VAR.labsScientists, min: 1 },
    vars: [[VAR.labsScientists, 1]],
    awayFrom: [98],
  },
  {
    key: 'mable-labs',
    ready: [{ var: VAR.labs, min: 3 }],
    done: { var: VAR.labsMable, min: 1 },
    vars: [[VAR.labsMable, 1]],
    items: [{ item: 700, name: 'elevatorKey' }],
    awayFrom: [99],
  },
  {
    key: 'xerosic-labs',
    ready: [{ var: VAR.labs, min: 3 }],
    done: { var: VAR.labsXerosic, min: 1 },
    set: [779],
    vars: [[VAR.labsXerosic, 1]],
    awayFrom: [95],
  },
  {
    key: 'lysandre-hideout',
    ready: [{ var: VAR.geosenge, min: 7 }],
    done: { var: VAR.hideout, min: 1 },
    set: [783, 784, 797],
    vars: [[VAR.hideout, 1], [VAR.labsLift, 1]],
    awayFrom: [21, 97, 339],
  },
  {
    key: 'sycamore-couriway',
    ready: [{ var: VAR.anistar, min: 5 }],
    done: { var: VAR.couriway, min: 1 },
    set: [768],
    clear: [2688],
    vars: [[VAR.couriway, 1]],
    awayFrom: [38, 85],
  },
  {
    // Xana, Beni y Trovato, seguidos.
    key: 'friends-route-19',
    ready: [{ var: VAR.anistar, min: 5 }],
    done: { var: VAR.route19, min: 1 },
    set: [791, 792, 793],
    vars: [[VAR.route19, 1]],
    items: [{ item: 424, name: 'waterfall' }],
    awayFrom: [281],
  },
  {
    key: 'gym-wulfric',
    ready: [{ var: VAR.route19, min: 1 }],
    badge: { bit: 7, name: 'iceberg' },
    tm: { item: 340 /* MT13 */ },
    gym: [31, 32, 168, 169],
    clear: [2692],
    exit: { map: 226, place: 'snowbelleGym', leader: 26, clear: [770], vars: [[VAR.snowbelle, 2]] },
    awayFrom: [226],
  },
  {
    key: 'rival-victory-road',
    ready: [{ badge: 7 }],
    done: { var: VAR.victoryRoad, min: 1 },
    set: [835],
    vars: [[VAR.victoryRoad, 1]],
    bonus: [{ item: 29, quantity: 2, name: 'maxRevives' }],
    awayFrom: [325],
  },
];
