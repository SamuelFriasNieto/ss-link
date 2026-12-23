// Los jefes de Diamante (y Perla) y lo que el juego hace al vencerlos (ADR 0030 y 0053). Es dato del juego, igual en todas sus
// versiones: sale de los guiones de la ROM. Va en el orden de la historia, que es en el que se dan: Fantina es la quinta.
//
// Al lado de cada número va el nombre de github.com/pret/pokeplatinum: los mapas y las variables tienen el mismo número, y
// las marcas también, salvo de la 400 a la 692, que son la de Platino más 30.
//
// No están (ADR 0053): los reclutas con guion propio, la Liga y las revanchas. Tampoco existen los combates de Platino con
// Helio en Pueblo Caelestis, con Lectro y Fausto en la Zona de Combate ni con Venus y Ceres en la Montaña Dura.

import type { Boss } from '../../story/bosses';

// prettier-ignore
export const BOSSES: readonly Boss[] = [
  {
    key: 'gym-roark',
    name: 'Roco',
    ready: [{ var: 16503 /* JUBILIFE_CITY_STATE */, min: 2 }],
    // Vuelve de la mina, y el rival deja de tapar la puerta del gimnasio.
    steps: [{
      unless: { flag: 122 /* ROARK_RETURNED_TO_OREBURGH_GYM */ },
      set: [122 /* ROARK_RETURNED_TO_OREBURGH_GYM */, 424 /* HIDE_OREBURGH_MINE_B2F_ROARK */, 410 /* HIDE_OREBURGH_CITY_RIVAL */],
    }],
    badge: { bit: 0, name: 'Medalla Lignito' },
    tm: { item: 403, flag: 117, name: 'MT76' },
    gym: [244 /* YOUNGSTER_JONATHON */, 245 /* YOUNGSTER_DARIUS */],
    set: [605 /* HIDE_POKECENTER_BASEMENT_BLOCKADE */, 438 /* HIDE_SANDGEM_TOWN_LAB_PROF_ROWAN */],
    clear: [408 /* HIDE_JUBILIFE_CITY_COUNTERPART */, 443 /* HIDE_JUBILIFE_ROWAN */, 442 /* HIDE_JUBILIFE_GALACTIC_GRUNTS */],
    vars: [[16624 /* GTS_ACCESS_STATE */, 1], [16505 /* OREBURGH_CITY_STATE */, 2], [16503 /* JUBILIFE_CITY_STATE */, 3]],
    awayFrom: [3 /* JUBILIFE_CITY */, 45 /* OREBURGH_CITY */, 199 /* OREBURGH_MINE_B2F */],
  },
  {
    key: 'gym-gardenia',
    name: 'Gardenia',
    // Espera ante su gimnasio, tapando la entrada.
    steps: [{
      unless: { flag: 575 /* HIDE_ETERNA_CITY_GYM_GARDENIA */ },
      set: [575 /* HIDE_ETERNA_CITY_GYM_GARDENIA */],
    }],
    badge: { bit: 1, name: 'Medalla Bosque' },
    tm: { item: 413, flag: 116, name: 'MT86' },
    gym: [259 /* AROMA_LADY_JENNA */, 260 /* AROMA_LADY_ANGELA */, 324 /* LASS_CAROLINE */, 348 /* BEAUTY_LINDSAY */],
    clear: [416 /* la quita su guion, pero ningún personaje depende de ella */],
    awayFrom: [65 /* ETERNA_CITY */, 67 /* ETERNA_CITY_GYM */],
  },
  {
    key: 'gym-maylene',
    name: 'Brega',
    badge: { bit: 2, name: 'Medalla Adoquín' },
    tm: { item: 387, flag: 157, name: 'MT60' },
    gym: [309 /* BLACK_BELT_COLBY */, 310 /* BLACK_BELT_DARREN */, 311 /* BLACK_BELT_RAFAEL */, 312 /* BLACK_BELT_JEFFERY */],
    exit: {
      map: 133 /* VEILSTONE_CITY_GYM */,
      place: 'el gimnasio de Ciudad Rocavelo',
      leader: 317 /* LEADER_MAYLENE */,
      clear: [454 /* HIDE_VEILSTONE_COUNTERPART */],
      vars: [[16509 /* VEILSTONE_WAREHOUSE_GUARDS_FIGHTABLE */, 1], [16666 /* VEILSTONE_CITY_COUNTERPART_NEEDS_HELP_STATE */, 1]],
    },
    awayFrom: [],
  },
  {
    key: 'gym-wake',
    name: 'Mananti',
    badge: { bit: 3, name: 'Medalla Ciénaga' },
    tm: { item: 382, flag: 156, name: 'MT55' },
    gym: [293 /* FISHERMAN_ERICK */, 339 /* SAILOR_DAMIAN */, 401 /* FISHERMAN_WALTER */, 483 /* SAILOR_SAMSON */, 497 /* TUBER_JACKY */, 498 /* TUBER_CAITLYN */],
    // No la lee ningún guion: a diferencia de Platino, nada salta al salir de su gimnasio.
    vars: [[16508 /* PASTORIA_CITY_STATE */, 1]],
    awayFrom: [],
  },
  {
    key: 'gym-fantina',
    name: 'Fantina',
    // La MO03 de las ruinas de Pueblo Caelestis: antes, su gimnasio está cerrado.
    ready: [{ flag: 2445 /* la MO03, recibida */ }],
    badge: { bit: 4, name: 'Medalla Reliquia' },
    tm: { item: 392, flag: 125, name: 'MT65' },
    gym: [266 /* CAMPER_DREW */, 280 /* ACE_ALLEN */, 284 /* ACE_CATHERINE */, 325 /* LASS_MOLLY */, 330 /* PICNICKER_CHEYENNE */, 340 /* SCHOOL_KID_CHANCE */, 343 /* SCHOOL_KID_MACKENZIE */, 357 /* YOUNGSTER_DONNY */],
    exit: {
      map: 88 /* HEARTHOME_CITY_GYM_ENTRANCE_ROOM */,
      place: 'el gimnasio de Ciudad Corazón',
      leader: 318 /* LEADER_FANTINA */,
      clear: [456 /* Cintia, ante el gimnasio */],
      vars: [[16593 /* HAS_ENTERED_HEARTHOME_GYM_BEFORE */, 1]],
    },
    awayFrom: [],
  },
  {
    key: 'gym-byron',
    name: 'Acerón',
    ready: [{ var: 16504 /* CANALAVE_CITY_STATE */, min: 1 }],
    badge: { bit: 5, name: 'Medalla Mina' },
    tm: { item: 418, flag: 146, name: 'MT91' },
    gym: [232 /* BLACK_BELT_DAVID */, 256 /* WORKER_JACKSON */, 257 /* WORKER_GARY */, 279 /* ACE_CESAR */, 283 /* ACE_BREANNA */, 314 /* BLACK_BELT_RICKY */, 367 /* WORKER_GERARDO */],
    exit: {
      map: 35 /* CANALAVE_CITY_GYM */,
      place: 'el gimnasio de Ciudad Canal',
      leader: 250 /* LEADER_BYRON */,
      set: [438 /* HIDE_SANDGEM_TOWN_LAB_PROF_ROWAN */],
      clear: [464 /* HIDE_CANALAVE_CITY_RIVAL_BRIDGE */, 468 /* HIDE_CANALAVE_LIBRARY_COUNTERPART */, 469 /* HIDE_CANALAVE_LIBRARY_ROWAN */, 470 /* HIDE_CANALAVE_LIBRARY_RIVAL */],
      vars: [[16504 /* CANALAVE_CITY_STATE */, 2]],
    },
    awayFrom: [],
  },
  {
    key: 'gym-candice',
    name: 'Inverna',
    // El almacén de Ciudad Rocavelo, de donde quita a los reclutas de la puerta.
    ready: [{ flag: 257 /* el almacén de Rocavelo, hecho */ }],
    badge: { bit: 6, name: 'Medalla Carámbano' },
    tm: { item: 399, flag: 158, name: 'MT72' },
    gym: [268 /* ACE_SERGIO */, 269 /* ACE_ISAIAH */, 270 /* ACE_SAVANNAH */, 271 /* ACE_ALICIA */, 827 /* ACE_ANTON */, 828 /* ACE_BRENNA */],
    set: [477 /* HIDE_VEILSTONE_GALACTIC_GRUNTS */],
    awayFrom: [132 /* VEILSTONE_CITY */],
  },
  {
    key: 'gym-volkner',
    name: 'Lectro',
    ready: [{ var: 16510 /* SUNYSHORE_CITY_STATE */, min: 1 }],
    // Vuelve del faro, y Fausto deja de tapar la puerta del gimnasio.
    steps: [{
      unless: { flag: 354 /* VOLKNER_RETURNED_TO_GYM */ },
      set: [354 /* VOLKNER_RETURNED_TO_GYM */, 671 /* HIDE_VISTA_LIGHTHOUSE_VOLKNER */, 599 /* HIDE_SUNYSHORE_CITY_FLINT */],
    }],
    badge: { bit: 7, name: 'Medalla Faro' },
    tm: { item: 384, flag: 182, name: 'MT57' },
    gym: [281 /* ACE_ZACHERY */, 285 /* ACE_DESTINY */, 301 /* GUITARIST_JERRY */, 302 /* GUITARIST_PRESTON */, 303 /* GUITARIST_LONNIE */, 331 /* POKE_KID_MEGHAN */, 341 /* SCHOOL_KID_FORREST */, 344 /* SCHOOL_KID_TIERA */],
    awayFrom: [150 /* SUNYSHORE_CITY */, 164 /* VISTA_LIGHTHOUSE */],
  },
];
