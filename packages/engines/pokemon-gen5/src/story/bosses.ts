// Los jefes de Blanco y Negro y lo que el juego hace al vencerlos (ADR 0030 y 0053). Es dato del juego, idéntico en `IRAS` y en
// `IRBS`: sale de sus guiones (`a/0/5/7`) y se contrastó con lo que hace LinkCable. Va en el orden de la historia, que es en el
// que se dan. Los mapas de `awayFrom` son donde está el jefe, donde hay alguien que viene o se va con lo que cambia y donde
// salta una escena que deja lista.
//
// No están (ADR 0053): Cheren y Bel en casa, que siguen aunque pierdas; la Liga, con N y Ghechis; lo de después de ella; y los
// reclutas del Equipo Plasma, que cada uno gana los suyos.
import type { Boss } from '@ss-link/family-pokemon';

/** La variable que dice hasta dónde se ha llegado en cada sitio. */
const VAR = {
  accumulaN: 0x407a, route2: 0x407d, striatonExit: 0x4088, route3: 0x4095, nacrene: 0x4092, museum: 0x4084, pinwheel: 0x408c, casteliaPlasma: 0x40d7,
  castelia: 0x40af, casteliaGate: 0x40ac, casteliaGym: 0x40ad, route4: 0x409c, nimbasaN: 0x408e, route5: 0x4093, driftveil: 0x408f, driftveilGym: 0x409a,
  chargestone: 0x409b, mistralton: 0x4099, twist: 0x40b4, icirrus: 0x4097, dragonspiral: 0x40a7, dragonspiralMap: 0x4035, route8: 0x40cb, opelucidHouse: 0x40a8,
  opelucidGym: 0x40a9, opelucid: 0x40b8,
};

// prettier-ignore
export const BOSSES: readonly Boss[] = [
  {
    key: 'n-accumula',
    name: 'N en Pueblo Terracota',
    ready: [{ var: VAR.accumulaN, min: 2 }],
    done: { var: VAR.accumulaN, min: 3 },
    set: [518, 522, 523, 524, 525, 528],
    clear: [638],
    vars: [[VAR.accumulaN, 3]],
    awayFrom: [397, 398],
  },
  {
    key: 'bianca-route-2',
    name: 'Bel en la Ruta 2',
    ready: [{ var: VAR.route2, min: 1 }],
    done: { var: VAR.route2, min: 2 },
    vars: [[VAR.route2, 2]],
    awayFrom: [319],
  },
  {
    key: 'cheren-striaton',
    name: 'Cheren en Ciudad Gres',
    done: { flag: 192 },
    set: [192, 538],
    clear: [539],
    bonus: { item: 155, quantity: 3, name: '3 Bayas Aranja' },
    awayFrom: [6, 15],
  },
  {
    // Zeo, Millo o Maíz, según el inicial de cada partida: dejan lo mismo.
    key: 'gym-striaton',
    name: 'el líder de Ciudad Gres',
    ready: [{ flag: 192 }],
    steps: [{ unless: { flag: 539 }, set: [539 /* quien tapa la puerta del gimnasio */] }],
    badge: { bit: 0, name: 'Medalla Trío' },
    tm: { item: 410, name: 'MT83' },
    gym: [9, 10],
    set: [542, 2417],
    clear: [540],
    // Al salir te llevan a por la MO01.
    exit: { map: 7, place: 'el gimnasio de Ciudad Gres', leader: 11, vars: [[VAR.striatonExit, 1]] },
    awayFrom: [6, 15],
  },
  {
    key: 'cheren-route-3',
    name: 'Cheren en la Ruta 3',
    // Pasado el Solar de los Sueños.
    ready: [{ var: VAR.striatonExit, min: 3 }],
    done: { var: VAR.route3, min: 1 },
    set: [517, 532],
    // Cheren y Bel esperan delante de la cueva: el guion solo la vuelve a poner si pierdes.
    clear: [572],
    vars: [[VAR.route3, 1]],
    awayFrom: [321, 152],
  },
  {
    key: 'n-nacrene',
    name: 'N en Ciudad Esmalte',
    ready: [{ var: VAR.nacrene, min: 1 }],
    done: { var: VAR.nacrene, min: 2 },
    vars: [[VAR.nacrene, 2]],
    awayFrom: [16],
  },
  {
    key: 'gym-lenora',
    name: 'Aloe',
    ready: [{ var: VAR.nacrene, min: 2 }],
    badge: { bit: 1, name: 'Medalla Base' },
    tm: { item: 394, name: 'MT67' },
    set: [126, 550, 564, 2416, 2418],
    clear: [548, 552, 562, 563, 648],
    vars: [[VAR.pinwheel, 1]],
    // Al salir, el robo del museo y, en la calle, el Bosque Azulejo.
    exit: { map: 19, place: 'el gimnasio de Ciudad Esmalte', leader: 21, vars: [[VAR.museum, 2], [VAR.nacrene, 3]] },
    awayFrom: [16, 17, 19, 154, 155],
  },
  {
    key: 'gym-burgh',
    name: 'Camus',
    // El Equipo Plasma y Ghechis, en Ciudad Porcelana.
    ready: [{ var: VAR.casteliaPlasma, min: 1 }],
    badge: { bit: 2, name: 'Medalla Élitro' },
    tm: { item: 403, name: 'MT76' },
    gym: [196, 198, 199, 200],
    set: [130, 131, 2419],
    vars: [[VAR.route4, 1], [VAR.casteliaGate, 1], [VAR.casteliaGym, 2], [VAR.castelia, 4]],
    awayFrom: [31, 51, 326],
  },
  {
    key: 'bianca-castelia',
    name: 'Bel en el Acceso Porcelana',
    ready: [{ var: VAR.casteliaGate, min: 1 }],
    done: { var: VAR.casteliaGate, min: 2 },
    vars: [[VAR.casteliaGate, 2]],
    awayFrom: [51],
  },
  {
    key: 'cheren-route-4',
    name: 'Cheren en la Ruta 4',
    ready: [{ var: VAR.route4, min: 1 }],
    done: { var: VAR.route4, min: 2 },
    set: [640],
    vars: [[VAR.route4, 2]],
    awayFrom: [326],
  },
  {
    key: 'n-nimbasa',
    name: 'N en Ciudad Mayólica',
    done: { var: VAR.nimbasaN, min: 1 },
    set: [553, 699],
    vars: [[VAR.nimbasaN, 1]],
    awayFrom: [64],
  },
  {
    key: 'gym-elesa',
    name: 'Camila',
    badge: { bit: 3, name: 'Medalla Voltio' },
    tm: { item: 399, name: 'MT72' },
    gym: [66, 68],
    set: [565, 2420],
    clear: [568, 735],
    vars: [[VAR.route5, 1]],
    awayFrom: [63, 64, 329],
  },
  {
    key: 'cheren-route-5',
    name: 'Cheren en la Ruta 5',
    ready: [{ var: VAR.route5, min: 1 }],
    done: { var: VAR.route5, min: 2 },
    clear: [566, 567],
    vars: [[VAR.route5, 2]],
    awayFrom: [329],
  },
  {
    key: 'gym-clay',
    name: 'Yakón',
    // Los siete sabios, en el Almacén Frigorífico.
    ready: [{ var: VAR.driftveil, min: 3 }],
    badge: { bit: 4, name: 'Medalla Temblor' },
    gym: [95, 168, 201, 202, 203],
    set: [568, 598, 2421],
    vars: [[VAR.driftveilGym, 1], [VAR.driftveil, 4]],
    awayFrom: [96, 97, 194, 329],
  },
  {
    key: 'bianca-driftveil',
    name: 'Bel en Ciudad Fayenza',
    ready: [{ var: VAR.driftveil, min: 4 }],
    done: { var: VAR.driftveil, min: 5 },
    vars: [[VAR.driftveil, 5]],
    items: [{ item: 421, name: 'la MO02 (Vuelo)' }],
    awayFrom: [96],
  },
  {
    key: 'n-chargestone',
    name: 'N en la Cueva Electrorroca',
    ready: [{ var: VAR.chargestone, min: 4 }],
    done: { var: VAR.chargestone, min: 5 },
    // Lo que le contestas (340) solo lo mira su palacio: cada uno, lo suyo.
    set: [584, 585, 738],
    vars: [[VAR.chargestone, 5]],
    awayFrom: [195, 196],
  },
  {
    key: 'gym-skyla',
    name: 'Gerania',
    // De vuelta de la Torre de los Cielos.
    ready: [{ var: VAR.mistralton, min: 1 }, { flag: 686 }],
    badge: { bit: 5, name: 'Medalla Jet' },
    tm: { item: 389, name: 'MT62' },
    gym: [70, 71, 125, 127, 128],
    set: [687, 2422],
    clear: [804],
    vars: [[VAR.twist, 1]],
    exit: { map: 108, place: 'el gimnasio de Ciudad Loza', leader: 25, vars: [[VAR.mistralton, 2]] },
    awayFrom: [107, 198],
  },
  {
    key: 'cheren-twist',
    name: 'Cheren en el Monte Tuerca',
    ready: [{ var: VAR.twist, min: 1 }],
    done: { var: VAR.twist, min: 2 },
    set: [658],
    vars: [[VAR.twist, 2]],
    items: [{ item: 422, name: 'la MO03 (Surf)' }],
    awayFrom: [198],
  },
  {
    key: 'gym-brycen',
    name: 'Junco',
    // El Monte Tuerca pone la variable a 1 sin mirar cuánto valía: antes de llegar a la ciudad, desharía la escena.
    ready: [{ var: VAR.icirrus, min: 2 }],
    badge: { bit: 6, name: 'Medalla Candelizo' },
    tm: { item: 406, name: 'MT79' },
    gym: [212, 213, 214, 215, 216, 217],
    set: [678, 2423],
    clear: [576, 577],
    // 790 es como apunta el juego que la Torre Duodraco pasa a ser el mapa roto.
    vars: [[VAR.dragonspiral, 1], [VAR.dragonspiralMap, 790]],
    exit: { map: 114, place: 'el gimnasio de Ciudad Teja', leader: 131, vars: [[VAR.icirrus, 3]] },
    awayFrom: [113, 202, 205],
  },
  {
    key: 'bianca-route-8',
    name: 'Bel en la Ruta 8',
    done: { var: VAR.route8, min: 1 },
    vars: [[VAR.route8, 1]],
    bonus: { item: 23, name: 'un Restaurar Todo' },
    awayFrom: [345],
  },
  {
    // Iris en Blanco y Lirio en Negro: solo cambia la marca, que nadie mira.
    key: 'gym-opelucid',
    name: 'el líder de Ciudad Caolín',
    ready: [{ var: VAR.opelucidHouse, min: 4 }],
    badge: { bit: 7, name: 'Medalla Leyenda' },
    tm: { item: 409, name: 'MT82' },
    gym: [265, 266, 267, 270, 271, 272, 275],
    vars: [[VAR.opelucidGym, 1]],
    editions: { white: { set: [2424] }, black: { set: [2425] } },
    exit: { map: 121, place: 'el gimnasio de Ciudad Caolín', leader: 132, vars: [[VAR.opelucid, 1]] },
    awayFrom: [120],
  },
  {
    key: 'cheren-route-10',
    name: 'Cheren en la Ruta 10',
    ready: [{ var: VAR.opelucid, min: 3 }],
    done: { var: VAR.opelucid, min: 4 },
    set: [594],
    vars: [[VAR.opelucid, 4]],
    bonus: { item: 29, quantity: 2, name: '2 Revivir Máximo' },
    awayFrom: [355],
  },
];
