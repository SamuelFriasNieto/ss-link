// Los jefes de Diamante (y Perla) y lo que el juego hace al vencerlos (ADR 0030 y 0053). Es dato del juego, igual en todas sus
// versiones: sale de los guiones de la ROM. Va en el orden de la historia, que es en el que se dan: Fantina es la quinta.
//
// Al lado de cada número va el nombre de github.com/pret/pokeplatinum: los mapas y las variables tienen el mismo número, y
// las marcas también, salvo de la 400 a la 692, que son la de Platino más 30
// (donde aquí hacen otra cosa, va en español lo que hacen).
//
// No están (ADR 0053): los reclutas con guion propio, la Liga y las revanchas. Tampoco existen los combates de Platino con
// Helio en Pueblo Caelestis, con Lectro y Fausto en la Zona de Combate ni con Venus y Ceres en la Montaña Dura.

import type { Boss } from '../../story/bosses';

// prettier-ignore
export const BOSSES: readonly Boss[] = [
  {
    key: 'rival-route-203',
    name: 'vuestro rival en la Ruta 203',
    done: { var: 16520 /* ROUTE_203_RIVAL_STATE */, min: 1 },
    set: [409 /* HIDE_ROUTE_203_RIVAL */],
    vars: [[16520 /* ROUTE_203_RIVAL_STATE */, 1]],
    awayFrom: [344 /* ROUTE_203 */],
  },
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
    key: 'mars-windworks',
    name: 'Venus en el Valle Eólico',
    done: { var: 16521 /* VALLEY_WINDWORKS_STATE */, min: 2 },
    // La niña de la Ruta 205: su escena es la única que quita a los reclutas de Pueblo Aromaflor.
    ready: [{ var: 16521 /* VALLEY_WINDWORKS_STATE */, min: 1 }],
    steps: [{
      unless: { var: 16591 /* VALLEY_WINDWORKS_TEAM_GALACTIC_STATE */, min: 1 },
      set: [428 /* HIDE_VALLEY_WINDWORKS_OUTSIDE_GRUNT_M */, 450 /* HIDE_VALLEY_WINDWORKS_BUILDING_GALACTIC_GRUNT_1 */],
    }],
    set: [448 /* HIDE_ROUTE_205_SOUTH_GRUNTS */, 451 /* HIDE_VALLEY_WINDWORKS_BUILDING_TEAM_GALACTIC */, 452 /* la pone su guion, pero ningún personaje depende de ella */, 534 /* HIDE_ROUTE_205_SOUTH_LITTLE_GIRL */, 2728 /* DAILY_WON_AGAINST_VALLEY_WINDWORKS_OUTSIDE_DRIFLOON */, 2440 /* música */],
    clear: [535 /* HIDE_VALLEY_WINDWORKS_BUILDING_LITTLE_GIRL */],
    vars: [[16521 /* VALLEY_WINDWORKS_STATE */, 2], [16591 /* VALLEY_WINDWORKS_TEAM_GALACTIC_STATE */, 2]],
    awayFrom: [347 /* ROUTE_205_SOUTH */, 200 /* VALLEY_WINDWORKS_OUTSIDE */, 201 /* VALLEY_WINDWORKS_BUILDING */],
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
    key: 'jupiter-eterna',
    name: 'Ceres en Ciudad Vetusta',
    done: { flag: 129 /* TEAM_GALACTIC_LEFT_ETERNA_BUILDING */ },
    // Cintia ya ha dado Corte. Aquí Ceres no toca su variable, como sí hace en Platino.
    ready: [{ var: 16506 /* ETERNA_CITY_STATE */, min: 1 }],
    set: [129 /* TEAM_GALACTIC_LEFT_ETERNA_BUILDING */, 539 /* HIDE_ETERNA_CITY_GALACTIC_GRUNTS */, 541 /* HIDE_TEAM_GALACTIC_ETERNA_BUILDING_4F_HOSTAGES */, 2439 /* música */],
    clear: [432 /* HIDE_CYCLE_SHOP_POKEFAN_M */, 542 /* HIDE_CYCLE_SHOP_CLEFAIRY */, 540 /* HIDE_ETERNA_CITY_POKECENTER_1F_BUNEARY */],
    awayFrom: [65 /* ETERNA_CITY */, 69 /* ETERNA_CITY_POKECENTER_1F */, 71 /* CYCLE_SHOP */, 72 /* TEAM_GALACTIC_ETERNA_BUILDING_1F */, 73 /* TEAM_GALACTIC_ETERNA_BUILDING_2F */, 74 /* TEAM_GALACTIC_ETERNA_BUILDING_3F */, 75 /* TEAM_GALACTIC_ETERNA_BUILDING_4F */],
  },
  {
    key: 'rival-hearthome',
    name: 'vuestro rival en Ciudad Corazón',
    done: { var: 16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE */, min: 2 },
    // La visita a la sala de concursos, que es la que lo trae.
    ready: [{ var: 16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE */, min: 1 }],
    set: [549 /* HIDE_HEARTHOME_CITY_ROUTE_209_GATE_RIVAL */],
    vars: [[16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE */, 2]],
    awayFrom: [86 /* HEARTHOME_CITY */],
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
    key: 'rival-pastoria',
    name: 'vuestro rival en Ciudad Pradera',
    done: { flag: 259 /* TALKED_TO_PASTORIA_CITY_GRUNT_M */ },
    // El recluta ya ha huido hacia el este.
    ready: [{ flag: 258 /* PASTORIA_CITY_GRUNT_M_MOVED_EAST */ }],
    set: [259 /* TALKED_TO_PASTORIA_CITY_GRUNT_M */, 455 /* HIDE_PASTORIA_CITY_RIVAL */, 554 /* HIDE_PASTORIA_CITY_GRUNT_M */],
    awayFrom: [120 /* PASTORIA_CITY */, 373 /* ROUTE_213 */],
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
    key: 'rival-canalave',
    name: 'vuestro rival en Ciudad Canal',
    done: { var: 16504 /* CANALAVE_CITY_STATE */, min: 1 },
    set: [464 /* HIDE_CANALAVE_CITY_RIVAL_BRIDGE */],
    vars: [[16504 /* CANALAVE_CITY_STATE */, 1]],
    awayFrom: [33 /* CANALAVE_CITY */],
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
    key: 'saturn-valor',
    name: 'Saturno en el Lago Valor',
    done: { flag: 318 /* DEFEATED_COMMANDER_SATURN_VALOR_CAVERN */ },
    // La explosión, y lo que se habla al salir de la biblioteca.
    ready: [{ var: 16504 /* CANALAVE_CITY_STATE */, min: 5 }],
    set: [318 /* DEFEATED_COMMANDER_SATURN_VALOR_CAVERN */, 474 /* HIDE_LAKE_VALOR_GALACTIC */, 2436 /* música */],
    awayFrom: [314 /* LAKE_VALOR_DRAINED */, 316 /* VALOR_CAVERN */, 334 /* VERITY_LAKEFRONT */],
  },
  {
    key: 'mars-verity',
    name: 'Venus en el Lago Veraz',
    done: { flag: 186 /* TEAM_GALACTIC_LEFT_LAKE_VERITY */ },
    ready: [{ flag: 318 /* DEFEATED_COMMANDER_SATURN_VALOR_CAVERN */ }],
    // Al entrar en el lago, Serbal pide ayuda contra ella.
    steps: [{
      unless: { var: 16535 /* LAKE_VERITY_PROF_ROWAN_STATE */, min: 1 },
      vars: [[16535 /* LAKE_VERITY_PROF_ROWAN_STATE */, 1]],
    }],
    set: [186 /* TEAM_GALACTIC_LEFT_LAKE_VERITY */, 478 /* HIDE_LAKE_VERITY_TEAM_GALACTIC */, 2446 /* música */],
    clear: [472 /* HIDE_LAKE_ACUITY_JUPITER */, 594 /* los reclutas de la entrada del lago */],
    vars: [[16595 /* LAKE_ACUITY_STATE */, 1]],
    awayFrom: [312 /* LAKE_VERITY */, 340 /* ACUITY_LAKEFRONT */, 318 /* LAKE_ACUITY */],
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
    key: 'cyrus-hq',
    name: 'Helio en la Base Galaxia',
    done: { var: 16598 /* GALACTIC_HQ_4F_STATE */, min: 1 },
    // El Lago Agudeza: su escena trae al recluta con la llave de la base.
    ready: [{ var: 16595 /* LAKE_ACUITY_STATE */, min: 2 }],
    set: [476 /* HIDE_GALACTIC_HQ_4F_CYRUS */],
    vars: [[16598 /* GALACTIC_HQ_4F_STATE */, 1]],
    bonus: { item: 1 /* MASTER_BALL */, name: 'una Master Ball' },
    awayFrom: [308 /* GALACTIC_HQ_4F */],
  },
  {
    key: 'saturn-hq',
    name: 'Saturno en la Base Galaxia',
    done: { flag: 2429 /* FREED_GALACTIC_HQ_POKEMON */ },
    // Antes, abriría el Monte Corona a quien no ha pasado por los lagos. Cuenta con el botón: sin pulsarlo no se sale de la sala.
    ready: [{ var: 16595 /* LAKE_ACUITY_STATE */, min: 2 }],
    set: [173 /* DEFEATED_GALACTIC_HQ_CONTROL_ROOM_SATURN */, 2429 /* FREED_GALACTIC_HQ_POKEMON */, 597 /* HIDE_GALACTIC_HQ_TEAM_GALACTIC */, 596 /* HIDE_GALACTIC_HQ_CONTROL_ROOM_LAKE_GUARDIANS */, 595 /* HIDE_MT_CORONET_2F_CAVE_PAINTING */],
    clear: [691 /* HIDE_MT_CORONET_1F_NORTH_ROOM_1_GRUNT_F */],
    awayFrom: [494 /* GALACTIC_HQ_CONTROL_ROOM */, 497 /* GALACTIC_HQ_LABORATORY */, 305 /* GALACTIC_HQ_1F */, 306 /* GALACTIC_HQ_2F */, 307 /* GALACTIC_HQ_3F */, 308 /* GALACTIC_HQ_4F */, 309 /* GALACTIC_HQ_B1F */, 310 /* GALACTIC_HQ_B2F */, 208 /* MT_CORONET_2F */, 218 /* MT_CORONET_1F_NORTH_ROOM_1 */],
  },
  {
    key: 'cyrus-spear-pillar',
    name: 'Helio en la Columna Lanza',
    done: { var: 16536 /* SPEAR_PILLAR_STATE */, min: 3 },
    // Los dos reclutas de la entrada, que cada uno vence en su partida.
    ready: [{ var: 16536 /* SPEAR_PILLAR_STATE */, min: 1 }],
    // Con Venus y Ceres, que pelean antes. Es el punto al que vuelve el juego si pierdes contra Dialga: cada uno lo pelea en su partida.
    set: [483 /* HIDE_SPEAR_PILLAR_RIVAL */, 486 /* HIDE_SPEAR_PILLAR_GRUNTS */, 487 /* HIDE_SPEAR_PILLAR_MARS_JUPITER */, 488 /* HIDE_SPEAR_PILLAR_CYRUS */, 492 /* Uxie */, 493 /* Mesprit */, 494 /* Azelf */, 2438 /* música */],
    clear: [484 /* Maya o León, a tu lado */, 485 /* Serbal */, 190 /* el efecto de pantalla de la escena */],
    vars: [[16536 /* SPEAR_PILLAR_STATE */, 3]],
    awayFrom: [220 /* SPEAR_PILLAR */],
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
  {
    key: 'rival-league',
    name: 'vuestro rival en la Liga Pokémon',
    done: { var: 16623 /* RIVAL_BEAT_SUNYSHORE_GYM */, min: 1 },
    set: [571 /* HIDE_POKEMON_LEAGUE_NORTH_POKECENTER_1F_RIVAL */],
    vars: [[16623 /* RIVAL_BEAT_SUNYSHORE_GYM */, 1]],
    awayFrom: [175 /* POKEMON_LEAGUE_NORTH_POKECENTER_1F */],
  },
];
