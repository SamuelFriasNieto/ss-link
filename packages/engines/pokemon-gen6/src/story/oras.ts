// Los jefes y los entrenadores de Rubí Omega y Zafiro Alfa, y lo que el juego hace al vencerlos (ADR 0030, 0033 y 0053). Es dato del
// juego: sale de sus guiones, leídos en la ROM de Rubí Omega e iguales en la de Zafiro Alfa, y las reglas son las de `bosses.ts`.
//
// El equipo enemigo es el Aqua en Zafiro Alfa y el Magma en Rubí Omega: lo que cambia con él va en `editions`, y a cada partida le
// llega lo de su juego. En varios sitios el último paso antes del combate se da en el mismo mapa, donde no se puede dar el jefe: se
// espera solo a haber llegado a la puerta. De dónde sale cada fila, en la investigación:
// https://github.com/SamuelFriasNieto/ss-link/blob/research/issue-632/docs/research/oras-historia.md
//
// No están, y cada uno gana los suyos (ADR 0053): Aquiles o Magno en la Caverna Abisal (despierta al legendario), el combate junto a
// Máximo en la Isla del Sur (da la Megapulsera, y a Latios o Latias), los reclutas con guion propio, la Liga y lo de después.
import { numbersIn } from '@ss-link/family-pokemon';
import type { BossTable } from './bosses';

/** La variable que dice hasta dónde se ha llegado en cada sitio. */
const VAR = {
  oldale: 16508,
  route103: 16509,
  petalburgGym: 16503,
  petalburg: 16505,
  rustboro: 16511,
  meteorFalls: 16518,
  lavaridge: 16519,
  route119: 16521,
  weatherInstitute: 16522,
  slateport: 16525,
  route110: 16526,
  mauville: 16527,
  /** También la Ruta 120: con el 2, Máximo ya ha dado lo suyo allí. */
  route121: 16530,
  lilycove: 16531,
  mtPyre: 16532,
  mtChimney: 16534,
  fallarbor: 16539,
  fortree: 16547,
  mossdeep: 16550,
  sootopolis: 16554,
  dewfordGym: 16563,
  magmaHideout: 16569,
  aquaHideout: 16570,
  victoryRoad: 16574,
  /** Lo que se compra para Ciudad Malvalona, por pasos: con cada medalla que toca, viene alguien más. */
  mauvilleHills: 16597,
  fieryPath: 16630,
  mauvilleGym: 16632,
  /** Por dónde va la historia, para los personajes que hablan de ella. */
  chapter: 16453,
};
const onStep = (step: number) => ({ when: { var: VAR.mauvilleHills, min: step }, unless: { var: VAR.mauvilleHills, min: step + 1 } });

// Aquí el juego sí marca como vencido al líder: en `exit`, `leader` es un entrenador que la ROM lleva de relleno, sin nombre, y que no
// está en ningún sitio.
// prettier-ignore
export const ORAS_BOSSES: readonly BossTable[] = [
  {
    key: 'rival-route-103',
    ready: [{ var: VAR.oldale, min: 1 }],
    done: { var: VAR.route103, min: 1 },
    set: [622],
    clear: [619],
    vars: [[VAR.route103, 1]],
    awayFrom: [7, 25],
  },
  {
    key: 'gym-roxanne',
    badge: { bit: 0, name: 'stone' },
    ready: [{ var: VAR.rustboro, min: 1 }],
    tm: { item: 366 /* MT39 */ },
    gym: [22, 561, 562, 667],
    // El robo de Devon.
    exit: { map: 441, place: 'rustboroGym', leader: 160, clear: [625, 626], vars: [[VAR.rustboro, 2]] },
    awayFrom: [441],
  },
  {
    key: 'gym-brawly',
    badge: { bit: 1, name: 'knuckle' },
    tm: { item: 335 /* MT08 */ },
    gym: [56, 59, 60, 563],
    set: [713, 1018],
    clear: [1019],
    vars: [[VAR.dewfordGym, 1]],
    awayFrom: [78, 428],
  },
  {
    key: 'rival-route-110',
    ready: [{ var: VAR.route110, min: 1 }],
    done: { var: VAR.route110, min: 3 },
    set: [532, 660, 661],
    vars: [[VAR.route110, 3]],
    items: [{ item: 471, name: 'dowsingMachine' }],
    awayFrom: [33],
  },
  {
    key: 'wally-mauville',
    ready: [{ var: VAR.route110, min: 3 }],
    done: { var: VAR.mauville, min: 3 },
    set: [662, 663],
    clear: [519],
    vars: [[VAR.mauville, 3], [VAR.chapter, 3]],
    items: [{ item: 425 /* MO06 */, name: 'rockSmash' }],
    awayFrom: [250, 445],
  },
  {
    key: 'gym-wattson',
    badge: { bit: 2, name: 'dynamo' },
    ready: [{ var: VAR.mauville, min: 3 }],
    tm: { item: 399 /* MT72 */ },
    gym: [34, 35, 567, 568, 614],
    set: [144],
    clear: [750],
    vars: [[VAR.mauville, 4], [VAR.mauvilleGym, 1]],
    steps: [{ ...onStep(2), clear: [833] }],
    awayFrom: [278, 440, 445],
  },
  {
    key: 'team-meteor-falls',
    ready: [{ var: VAR.fallarbor, min: 1 }],
    done: { var: VAR.meteorFalls, min: 1 },
    set: [637, 638, 639, 666, 690],
    clear: [636, 687],
    vars: [[VAR.meteorFalls, 1], [VAR.fallarbor, 2]],
    awayFrom: [10, 39, 71, 244],
  },
  {
    // El comandante va justo antes, en el mismo mapa, y a solas no deja nada.
    key: 'team-mt-chimney',
    ready: [{ var: VAR.meteorFalls, min: 1 }],
    done: { var: VAR.mtChimney, min: 3 },
    set: [150, 681, 682, 687, 1083],
    clear: [539, 683],
    vars: [[VAR.mtChimney, 3], [VAR.fieryPath, 1], [VAR.chapter, 5]],
    items: [{ item: 729, name: 'meteorite' }],
    editions: { 'omega-ruby': { set: [964] }, 'alpha-sapphire': { set: [965] } },
    awayFrom: [9, 15, 83, 85, 244, 385],
  },
  {
    key: 'gym-flannery',
    badge: { bit: 3, name: 'heat' },
    ready: [{ var: VAR.mtChimney, min: 3 }],
    tm: { item: 377 /* MT50 */ },
    gym: [81, 83, 85, 569, 613, 615, 823, 824],
    // El rival, con las Gafas Aislantes.
    exit: { map: 429, place: 'lavaridgeGym', leader: 161, set: [165, 707], clear: [711], vars: [[VAR.lavaridge, 1]] },
    awayFrom: [429],
  },
  {
    key: 'gym-norman',
    badge: { bit: 4, name: 'balance' },
    ready: [{ badge: 3 }, { var: VAR.petalburgGym, min: 3 }, { var: VAR.petalburg, min: 3 }],
    tm: { item: 394 /* MT67 */ },
    gym: [63, 64, 65, 66, 67, 68, 69, 570],
    clear: [646],
    // Al de la floristería solo lo espera quien ya ha hablado con él.
    steps: [{ ...onStep(4), clear: [835] }, { when: { flag: 171 }, unless: { var: VAR.petalburg, min: 4 }, clear: [826] }],
    // El padre de Blasco, con la MO de Surf. Al ganarle a Norman el juego saca al jugador a la calle; aquí, sale él.
    exit: { map: 431, place: 'petalburgGym', leader: 162, clear: [726, 773, 774], vars: [[VAR.petalburgGym, 4], [VAR.petalburg, 4]] },
    awayFrom: [26, 234, 278, 431, 432, 433, 434, 435, 436, 437, 438, 439],
  },
  {
    // Castform no se pierde: quien no lo tiene lo recoge hablando con el científico.
    key: 'team-weather-institute',
    ready: [{ item: 422 /* MO03, Surf */ }],
    done: { var: VAR.weatherInstitute, min: 2 },
    set: [642, 645, 686],
    clear: [644, 2939],
    vars: [[VAR.weatherInstitute, 2], [VAR.route119, 1], [VAR.chapter, 7]],
    editions: { 'omega-ruby': { set: [962] }, 'alpha-sapphire': { set: [963] } },
    awayFrom: [46, 392, 393],
  },
  {
    key: 'rival-route-119',
    ready: [{ var: VAR.route119, min: 1 }],
    done: { var: VAR.route119, min: 2 },
    set: [643],
    vars: [[VAR.route119, 2]],
    items: [{ item: 421 /* MO02 */, name: 'fly' }],
    awayFrom: [46],
  },
  {
    key: 'gym-winona',
    badge: { bit: 5, name: 'feather' },
    ready: [{ var: VAR.fortree, min: 2 }],
    tm: { item: 346 /* MT19 */ },
    gym: [115, 118, 516, 517, 571, 730],
    set: [982, 1020],
    clear: [1021, 1040],
    vars: [[VAR.route121, 1], [VAR.fortree, 3]],
    awayFrom: [17, 48, 50, 304, 442],
  },
  {
    // Cambia un Meteorito por otro: son tres objetos, y cada escena espera al suyo.
    key: 'rival-lilycove',
    ready: [{ var: VAR.route121, min: 2 }, { item: 751 }],
    done: { var: VAR.lilycove, min: 1 },
    set: [671, 1051],
    vars: [[VAR.lilycove, 1], [VAR.chapter, 8]],
    take: [751],
    items: [{ item: 771, name: 'meteorite' }],
    awayFrom: [18],
  },
  {
    key: 'team-mt-pyre',
    ready: [{ var: VAR.route121, min: 2 }],
    done: { var: VAR.mtPyre, min: 1 },
    set: [547, 548, 655, 656, 657, 674, 675],
    clear: [647, 704],
    vars: [[VAR.mtPyre, 1], [VAR.slateport, 3]],
    editions: {
      'omega-ruby': { set: [968], items: [{ item: 535, name: 'blueOrb' }] },
      'alpha-sapphire': { set: [969], items: [{ item: 534, name: 'redOrb' }] },
    },
    awayFrom: [14, 91, 275],
  },
  {
    key: 'team-hideout',
    ready: [{ var: VAR.slateport, min: 6 }],
    // Los Wailmer que cierran el paso, lo único que es igual en las dos guaridas.
    done: { flag: 672 },
    set: [672, 673],
    editions: {
      'omega-ruby': { set: [958, 996], vars: [[VAR.magmaHideout, 3]] },
      'alpha-sapphire': { set: [959, 995], vars: [[VAR.aquaHideout, 3]] },
    },
    awayFrom: [18, 92, 93, 94, 95, 169, 170, 171, 172],
  },
  {
    key: 'gym-tate-liza',
    badge: { bit: 6, name: 'mind' },
    // Los Wailmer que cierran el paso a Ciudad Algaria se van con la guarida.
    ready: [{ flag: 672 }],
    tm: { item: 331 /* MT04 */ },
    gym: [157, 158, 159, 225, 226, 320, 552],
    clear: [648, 649, 655, 656, 657],
    steps: [{ ...onStep(6), clear: [836] }],
    // Máximo.
    exit: { map: 443, place: 'mossdeepGym', leader: 164, clear: [716], vars: [[VAR.mossdeep, 1]] },
    awayFrom: [267, 275, 278, 443],
  },
  {
    key: 'gym-wallace',
    badge: { bit: 7, name: 'rain' },
    ready: [{ var: VAR.sootopolis, min: 5 }],
    items: [{ item: 424 /* MO05 */, name: 'waterfall' }],
    gym: [338, 339, 340, 341, 342, 572, 594, 646, 647],
    awayFrom: [444],
  },
  {
    key: 'wally-victory-road',
    ready: [{ badge: 7 }],
    done: { var: VAR.victoryRoad, min: 1 },
    vars: [[VAR.victoryRoad, 1]],
    bonus: [{ item: 109, name: 'dawnStone' }],
    awayFrom: [127],
  },
];

/**
 * Los entrenadores corrientes: los personajes de guion `3000 + n` o `5000 + n` (ver `trainers.ts`). Fuera queda el 944, Blasco en el
 * Área de Combate, que es de la historia. Los hay solo de un juego, los de las guaridas: el otro nunca los ve.
 */
// prettier-ignore
export const ORAS_TRAINERS = numbersIn([
  [7, 19], [21, 50], [53, 54], [56, 60], [74, 74], [77, 81], [83, 83], [85, 87], [89, 92], [94, 100], [102, 115], [118, 120], [123, 126],
  [129, 141], [143, 154], [156, 159], [163, 163], [165, 165], [167, 167], [179, 182], [185, 187], [189, 189], [191, 191], [193, 194],
  [206, 213], [215, 215], [217, 217], [219, 219], [221, 223], [225, 226], [228, 228], [233, 234], [237, 240], [242, 244], [248, 250],
  [252, 253], [256, 259], [261, 264], [272, 276], [279, 281], [283, 288], [301, 302], [305, 312], [314, 321], [323, 327], [330, 344],
  [346, 346], [348, 348], [352, 367], [492, 492], [502, 506], [515, 517], [533, 535], [538, 542], [544, 545], [550, 551], [558, 558],
  [562, 562], [564, 565], [568, 568], [573, 577], [579, 581], [584, 585], [591, 595], [613, 618], [631, 634], [639, 640], [644, 650],
  [667, 667], [714, 724], [729, 732], [737, 745], [750, 758], [763, 769], [774, 781], [786, 793], [798, 801], [806, 809], [814, 818],
  [823, 824], [827, 830], [835, 835], [858, 862], [948, 949],
]);
