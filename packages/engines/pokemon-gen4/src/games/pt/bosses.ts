// Los jefes de Platino y lo que el juego hace al vencerlos (ADR 0030 y 0053). Es dato del juego, igual en todas sus
// versiones: sale de los guiones de github.com/pret/pokeplatinum (los nombres de cada número van al lado). Va en
// el orden de la historia, que es en el que se dan.
//
// No están (ADR 0053): el rival de la Ruta 201, que sigue aunque pierdas; la Columna Lanza y el Mundo Distorsión, sin un
// punto intermedio seguro; la Liga; y las revanchas. Las marcas «música» y «DUMMY» las pone el guion y no cambian la historia.

import type { BossTable } from '../../story/bosses';

// prettier-ignore
export const BOSSES: readonly BossTable[] = [
  {
    key: 'rival-route-203',
    done: { var: 16520 /* ROUTE_203_RIVAL_STATE */, min: 1 },
    set: [379 /* HIDE_ROUTE_203_RIVAL */],
    vars: [[16520 /* ROUTE_203_RIVAL_STATE */, 1]],
    awayFrom: [344 /* ROUTE_203 */],
  },
  {
    key: 'gym-roark',
    ready: [{ var: 16503 /* JUBILIFE_CITY_STATE */, min: 2 }],
    steps: [{
      unless: { flag: 122 /* ROARK_RETURNED_TO_OREBURGH_GYM */ },
      set: [122 /* ROARK_RETURNED_TO_OREBURGH_GYM */, 394 /* HIDE_OREBURGH_MINE_B2F_ROARK */, 380 /* HIDE_OREBURGH_CITY_RIVAL: tapa la puerta del gimnasio */],
    }],
    badge: { bit: 0, name: 'coal' },
    tm: { item: 403, flag: 117 /* MT76 */ },
    gym: [244 /* YOUNGSTER_JONATHON */, 245 /* YOUNGSTER_DARIUS */],
    set: [575 /* HIDE_POKECENTER_BASEMENT_BLOCKADE */, 408 /* HIDE_SANDGEM_TOWN_LAB_PROF_ROWAN */],
    clear: [378 /* HIDE_JUBILIFE_CITY_COUNTERPART */, 413 /* HIDE_JUBILIFE_ROWAN */, 412 /* HIDE_JUBILIFE_GALACTIC_GRUNTS */],
    vars: [[16624 /* GTS_ACCESS_STATE */, 1], [16502 /* JUBILIFE_LOOKER_PAL_PAD_STATE */, 1], [16505 /* OREBURGH_CITY_STATE */, 2], [16503 /* JUBILIFE_CITY_STATE */, 3]],
    awayFrom: [3 /* JUBILIFE_CITY */, 45 /* OREBURGH_CITY */, 199 /* OREBURGH_MINE_B2F */],
  },
  {
    key: 'mars-windworks',
    done: { var: 16521 /* VALLEY_WINDWORKS_STATE */, min: 2 },
    // La niña de la Ruta 205: su escena es la única que quita a los reclutas de Pueblo Aromaflor.
    ready: [{ var: 16521 /* VALLEY_WINDWORKS_STATE */, min: 1 }],
    steps: [{
      unless: { var: 16591 /* VALLEY_WINDWORKS_TEAM_GALACTIC_STATE */, min: 1 },
      set: [398 /* HIDE_VALLEY_WINDWORKS_OUTSIDE_GRUNT_M */, 420 /* HIDE_VALLEY_WINDWORKS_BUILDING_GALACTIC_GRUNT_1 */],
    }],
    set: [418 /* HIDE_ROUTE_205_SOUTH_GRUNTS */, 421 /* HIDE_VALLEY_WINDWORKS_BUILDING_TEAM_GALACTIC */, 504 /* HIDE_ROUTE_205_SOUTH_LITTLE_GIRL */, 2728 /* DAILY_WON_AGAINST_VALLEY_WINDWORKS_OUTSIDE_DRIFLOON */, 2440 /* música */],
    clear: [383 /* HIDE_ROUTE_205_SOUTH_YOUNGSTER */, 505 /* HIDE_VALLEY_WINDWORKS_BUILDING_LITTLE_GIRL */],
    // La charla de Handsome en la puerta se da por vista (2, no 1): no abre nada, y quien no tenga la llave no puede entrar para salir.
    vars: [[16521 /* VALLEY_WINDWORKS_STATE */, 2], [16591 /* VALLEY_WINDWORKS_TEAM_GALACTIC_STATE */, 2], [16670 /* VALLEY_WINDWORKS_LOOKER_STATE */, 2]],
    awayFrom: [347 /* ROUTE_205_SOUTH */, 200 /* VALLEY_WINDWORKS_OUTSIDE */, 201 /* VALLEY_WINDWORKS_BUILDING */],
  },
  {
    key: 'gym-gardenia',
    steps: [{ unless: { flag: 536 /* HIDE_ETERNA_CITY_GARDENIA */ }, set: [536 /* HIDE_ETERNA_CITY_GARDENIA: espera ante su gimnasio */] }],
    badge: { bit: 1, name: 'forest' },
    tm: { item: 413, flag: 116 /* MT86 */ },
    gym: [259 /* AROMA_LADY_JENNA */, 260 /* AROMA_LADY_ANGELA */, 324 /* LASS_CAROLINE */, 348 /* BEAUTY_LINDSAY */],
    clear: [508 /* HIDE_ETERNA_FOREST_GARDENIA */],
    awayFrom: [65 /* ETERNA_CITY */, 203 /* ETERNA_FOREST */],
  },
  {
    key: 'jupiter-eterna',
    done: { flag: 129 /* TEAM_GALACTIC_LEFT_ETERNA_BUILDING */ },
    // Cintia ya ha dado Corte: su escena pide que la variable valga justo 1, y nadie más da la MO01.
    ready: [{ var: 16506 /* ETERNA_CITY_STATE */, min: 2 }],
    // Handsome se presenta al entrar en el edificio, y volvería a dejar allí a su recluta.
    steps: [{ unless: { var: 16669 /* TEAM_GALACTIC_ETERNA_BUILDING_1F_STATE */, min: 1 }, vars: [[16669 /* TEAM_GALACTIC_ETERNA_BUILDING_1F_STATE */, 1]] }],
    set: [129 /* TEAM_GALACTIC_LEFT_ETERNA_BUILDING */, 509 /* HIDE_ETERNA_CITY_GALACTIC_GRUNTS */, 443 /* HIDE_TEAM_GALACTIC_ETERNA_BUILDING_1F_LOOKER */, 450 /* HIDE_TEAM_GALACTIC_ETERNA_BUILDING_1F_GRUNT_M_LOOKER */, 511 /* HIDE_TEAM_GALACTIC_ETERNA_BUILDING_4F_HOSTAGES */, 2439 /* música */],
    clear: [402 /* HIDE_CYCLE_SHOP_POKEFAN_M */, 512 /* HIDE_CYCLE_SHOP_CLEFAIRY */, 510 /* HIDE_ETERNA_CITY_POKECENTER_1F_BUNEARY */],
    vars: [[16506 /* ETERNA_CITY_STATE */, 3]],
    awayFrom: [65 /* ETERNA_CITY */, 69 /* ETERNA_CITY_POKECENTER_1F */, 71 /* CYCLE_SHOP */, 72, 73, 74, 75 /* TEAM_GALACTIC_ETERNA_BUILDING_1F a 4F */],
  },
  {
    key: 'gym-fantina',
    badge: { bit: 4, name: 'relic' },
    tm: { item: 392, flag: 125 /* MT65 */ },
    gym: [266 /* CAMPER_DREW */, 280 /* ACE_TRAINER_ALLEN */, 284 /* ACE_TRAINER_CATHERINE */, 325 /* LASS_MOLLY */, 330 /* PICNICKER_CHEYENNE */, 340 /* SCHOOL_KID_CHANCE */, 343 /* SCHOOL_KID_MACKENZIE */, 357 /* YOUNGSTER_DONNY */],
    set: [518 /* HIDE_HEARTHOME_CITY_ROUTE_209_BLOCKADE */],
    clear: [519 /* HIDE_HEARTHOME_CITY_ROUTE_209_GATE_RIVAL */],
    vars: [[16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE */, 1]],
    awayFrom: [86 /* HEARTHOME_CITY */, 110 /* ROUTE_209_GATE_TO_HEARTHOME_CITY */],
  },
  {
    key: 'rival-hearthome',
    done: { var: 16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE */, min: 2 },
    ready: [{ var: 16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE: Fantina la pone a 1 sin mirar cuánto valía */, min: 1 }],
    set: [519 /* HIDE_HEARTHOME_CITY_ROUTE_209_GATE_RIVAL */],
    vars: [[16507 /* ROUTE_209_GATE_TO_HEARTHOME_CITY_STATE */, 2]],
    awayFrom: [110 /* ROUTE_209_GATE_TO_HEARTHOME_CITY */],
  },
  {
    key: 'gym-maylene',
    badge: { bit: 2, name: 'cobble' },
    tm: { item: 387, flag: 157 /* MT60 */ },
    gym: [309 /* BLACK_BELT_COLBY */, 310 /* BLACK_BELT_DARREN */, 311 /* BLACK_BELT_RAFAEL */, 312 /* BLACK_BELT_JEFFERY */],
    exit: {
      map: 133 /* VEILSTONE_CITY_GYM */,
      place: 'veilstoneGym',
      leader: 317 /* LEADER_MAYLENE */,
      set: [419 /* HIDE_GAME_CORNER_LOOKER */],
      clear: [424 /* HIDE_VEILSTONE_COUNTERPART */],
      vars: [[16509 /* VEILSTONE_WAREHOUSE_GUARDS_FIGHTABLE */, 1], [16666 /* VEILSTONE_CITY_COUNTERPART_NEEDS_HELP_STATE */, 1]],
    },
    awayFrom: [],
  },
  {
    key: 'rival-pastoria',
    done: { var: 16508 /* PASTORIA_CITY_STATE */, min: 2 },
    ready: [{ var: 16508 /* PASTORIA_CITY_STATE: el almacén de Rocavelo la pone a 1 sin mirar cuánto valía */, min: 1 }],
    set: [425 /* HIDE_PASTORIA_CITY_RIVAL */],
    vars: [[16508 /* PASTORIA_CITY_STATE */, 2]],
    awayFrom: [120 /* PASTORIA_CITY */],
  },
  {
    key: 'gym-wake',
    ready: [{ var: 16508 /* PASTORIA_CITY_STATE */, min: 1 }],
    badge: { bit: 3, name: 'fen' },
    tm: { item: 382, flag: 156 /* MT55 */ },
    gym: [293 /* FISHERMAN_ERICK */, 339 /* SAILOR_DAMIAN */, 401 /* FISHERMAN_WALTER */, 483 /* SAILOR_SAMSON */, 497 /* TUBER_JACKY */, 498 /* TUBER_CAITLYN */],
    exit: {
      map: 122 /* PASTORIA_CITY_GYM */,
      place: 'pastoriaGym',
      leader: 316 /* LEADER_WAKE */,
      set: [524 /* HIDE_PASTORIA_CITY_GRUNT_M */, 342 /* BLOCK_PASTORIA_CITY_CROAGUNK_EVENT */],
      vars: [[16508 /* PASTORIA_CITY_STATE */, 3]],
    },
    awayFrom: [],
  },
  {
    key: 'cyrus-celestic',
    done: { flag: 2445 /* DUMMY_0x098D: solo la pone su derrota, y nadie la mira */ },
    ready: [{ flag: 166 /* DELIVERED_OLD_CHARM: el recluta que tapa las ruinas */ }],
    // La anciana ya no está en su sitio, y su escena al pasar por delante la movería.
    steps: [{ unless: { var: 16625 /* CELESTIC_TOWN_ELDER_STATE */, min: 1 }, vars: [[16625 /* CELESTIC_TOWN_ELDER_STATE */, 1]] }],
    // Sin la 167, mirar la pintura lo haría salir otra vez.
    set: [2445 /* DUMMY_0x098D */, 167 /* EXAMINED_CELESTIC_TOWN_CAVE_PAINTING */, 667 /* HIDE_CELESTIC_TOWN_CAVE_CYRUS */, 553 /* HIDE_CELESTIC_TOWN_CAVE_ELDER */, 428 /* HIDE_CELESTIC_TOWN_ELDER */],
    clear: [451 /* HIDE_CELESTIC_TOWN_NORTH_HOUSE_ELDER */],
    items: [{ item: 422 /* HM03 */, name: 'surf' }],
    // Al salir de las ruinas, Cintia manda a Ciudad Canal y abre la Ruta 218.
    exit: {
      map: 449 /* CELESTIC_TOWN_CAVE */,
      place: 'celesticRuins',
      leader: 913 /* GALACTIC_BOSS_CYRUS_CELESTIC_TOWN_RUINS */,
      clear: [445 /* HIDE_CELESTIC_TOWN_CYNTHIA */],
      vars: [[16500 /* CELESTIC_TOWN_STATE */, 1]],
    },
    awayFrom: [442 /* CELESTIC_TOWN */, 445 /* CELESTIC_TOWN_NORTH_HOUSE */, 449 /* CELESTIC_TOWN_CAVE */],
  },
  {
    key: 'rival-canalave',
    done: { var: 16504 /* CANALAVE_CITY_STATE */, min: 1 },
    set: [434 /* HIDE_CANALAVE_CITY_RIVAL_BRIDGE */],
    vars: [[16504 /* CANALAVE_CITY_STATE */, 1]],
    awayFrom: [33 /* CANALAVE_CITY */],
  },
  {
    key: 'gym-byron',
    ready: [{ var: 16504 /* CANALAVE_CITY_STATE */, min: 1 }],
    badge: { bit: 5, name: 'mine' },
    tm: { item: 418, flag: 146 /* MT91 */ },
    gym: [232 /* BLACK_BELT_DAVID */, 256 /* WORKER_JACKSON */, 257 /* WORKER_GARY */, 279 /* ACE_TRAINER_CESAR */, 283 /* ACE_TRAINER_BREANNA */, 314 /* BLACK_BELT_RICKY */, 367 /* WORKER_GERARDO */],
    exit: {
      map: 35 /* CANALAVE_CITY_GYM */,
      place: 'canalaveGym',
      leader: 250 /* LEADER_BYRON */,
      set: [408 /* HIDE_SANDGEM_TOWN_LAB_PROF_ROWAN */],
      clear: [434 /* HIDE_CANALAVE_CITY_RIVAL_BRIDGE */, 716 /* HIDE_CANALAVE_CITY_RIVAL_LIBRARY */, 440 /* HIDE_CANALAVE_LIBRARY_RIVAL */, 438 /* HIDE_CANALAVE_LIBRARY_COUNTERPART */, 439 /* HIDE_CANALAVE_LIBRARY_ROWAN */],
      vars: [[16504 /* CANALAVE_CITY_STATE */, 2]],
    },
    awayFrom: [],
  },
  {
    key: 'saturn-valor',
    done: { flag: 318 /* DEFEATED_COMMANDER_SATURN_VALOR_CAVERN */ },
    ready: [{ var: 16504 /* CANALAVE_CITY_STATE: la explosión, y lo que se habla al salir de la biblioteca */, min: 5 }],
    set: [318 /* DEFEATED_COMMANDER_SATURN_VALOR_CAVERN */, 444 /* HIDE_LAKE_VALOR_GALACTIC */, 2436 /* música */],
    awayFrom: [314 /* LAKE_VALOR_DRAINED */, 316 /* VALOR_CAVERN */, 334 /* VERITY_LAKEFRONT: elige a qué lago se entra */],
  },
  {
    key: 'mars-verity',
    done: { flag: 186 /* TEAM_GALACTIC_LEFT_LAKE_VERITY */ },
    ready: [{ flag: 318 /* DEFEATED_COMMANDER_SATURN_VALOR_CAVERN */ }],
    // Al entrar en el lago, Serbal pide ayuda contra ella.
    steps: [{ unless: { var: 16535 /* LAKE_VERITY_PROF_ROWAN_STATE */, min: 1 }, vars: [[16535 /* LAKE_VERITY_PROF_ROWAN_STATE */, 1]] }],
    set: [186 /* TEAM_GALACTIC_LEFT_LAKE_VERITY */, 448 /* HIDE_LAKE_VERITY_TEAM_GALACTIC */, 666 /* HIDE_MT_CORONET_1F_NORTH_ROOM_1_GRUNTS_M */, 2446 /* música */],
    clear: [442 /* HIDE_LAKE_ACUITY_JUPITER */],
    vars: [[16595 /* LAKE_ACUITY_STATE */, 1]],
    awayFrom: [312 /* LAKE_VERITY */, 340 /* ACUITY_LAKEFRONT: elige a qué lago se entra */, 318 /* LAKE_ACUITY */, 218 /* MT_CORONET_1F_NORTH_ROOM_1 */],
  },
  {
    key: 'gym-candice',
    ready: [{ var: 16671 /* VEILSTONE_CITY_GALACTIC_WAREHOUSE_STATE */, min: 1 }],
    badge: { bit: 6, name: 'icicle' },
    tm: { item: 399, flag: 158 /* MT72 */ },
    gym: [268 /* ACE_TRAINER_SERGIO */, 269 /* ACE_TRAINER_ISAIAH */, 270 /* ACE_TRAINER_SAVANNAH */, 271 /* ACE_TRAINER_ALICIA */, 827 /* ACE_TRAINER_ANTON */, 828 /* ACE_TRAINER_BRENNA */],
    set: [447 /* HIDE_VEILSTONE_GALACTIC_GRUNTS */],
    awayFrom: [132 /* VEILSTONE_CITY */],
  },
  {
    key: 'cyrus-hq',
    done: { var: 16598 /* GALACTIC_HQ_4F_STATE */, min: 1 },
    // El Lago Agudeza: su escena trae al recluta con la llave de la base.
    ready: [{ var: 16595 /* LAKE_ACUITY_STATE */, min: 2 }],
    set: [446 /* HIDE_GALACTIC_HQ_4F_CYRUS */],
    vars: [[16598 /* GALACTIC_HQ_4F_STATE */, 1]],
    bonus: [{ item: 1 /* MASTER_BALL */, name: 'masterBall' }],
    awayFrom: [308 /* GALACTIC_HQ_4F */],
  },
  {
    key: 'saturn-hq',
    // Con el botón que suelta a los tres Pokémon: tras el combate, el juego no deja salir de la sala sin pulsarlo.
    done: { flag: 2429 /* FREED_GALACTIC_HQ_POKEMON */ },
    ready: [{ var: 16595 /* LAKE_ACUITY_STATE: antes, abriría el Monte Corona a quien no ha pasado por los lagos */, min: 2 }],
    set: [173 /* DEFEATED_GALACTIC_HQ_CONTROL_ROOM_SATURN */, 2429 /* FREED_GALACTIC_HQ_POKEMON */, 567 /* HIDE_GALACTIC_HQ_TEAM_GALACTIC */, 566 /* HIDE_GALACTIC_HQ_CONTROL_ROOM_LAKE_GUARDIANS */, 565 /* HIDE_MT_CORONET_2F_CAVE_PAINTING */],
    clear: [661 /* HIDE_MT_CORONET_1F_NORTH_ROOM_1_GRUNT_F */, 386 /* HIDE_MT_CORONET_2F_CAVE_PAINTING_SHARDS */],
    vars: [[16553 /* MT_CORONET_2F_STATE */, 1]],
    awayFrom: [494 /* GALACTIC_HQ_CONTROL_ROOM */, 497 /* GALACTIC_HQ_LABORATORY */, 305, 306, 307, 308 /* GALACTIC_HQ_1F a 4F */, 309, 310 /* GALACTIC_HQ_B1F y B2F */, 208 /* MT_CORONET_2F */, 218 /* MT_CORONET_1F_NORTH_ROOM_1 */],
  },
  {
    key: 'gym-volkner',
    ready: [{ var: 16510 /* SUNYSHORE_CITY_STATE */, min: 1 }],
    steps: [{
      unless: { flag: 354 /* VOLKNER_RETURNED_TO_GYM */ },
      set: [354 /* VOLKNER_RETURNED_TO_GYM */, 641 /* HIDE_VISTA_LIGHTHOUSE_VOLKNER */, 569 /* HIDE_SUNYSHORE_CITY_FLINT: tapa la puerta del gimnasio */],
    }],
    badge: { bit: 7, name: 'beacon' },
    tm: { item: 384, flag: 182 /* MT57 */ },
    gym: [281 /* ACE_TRAINER_ZACHERY */, 285 /* ACE_TRAINER_DESTINY */, 301 /* GUITARIST_JERRY */, 302 /* GUITARIST_PRESTON */, 303 /* GUITARIST_LONNIE */, 331 /* POKE_KID_MEGHAN */, 341 /* SCHOOL_KID_FORREST */, 344 /* SCHOOL_KID_TIERA */],
    vars: [[16510 /* SUNYSHORE_CITY_STATE */, 2]],
    awayFrom: [150 /* SUNYSHORE_CITY */, 164 /* VISTA_LIGHTHOUSE */],
  },
  {
    key: 'rival-league',
    done: { var: 16623 /* RIVAL_BEAT_SUNYSHORE_GYM */, min: 1 },
    set: [541 /* HIDE_POKEMON_LEAGUE_NORTH_POKECENTER_1F_RIVAL */],
    vars: [[16623 /* RIVAL_BEAT_SUNYSHORE_GYM */, 1]],
    awayFrom: [175 /* POKEMON_LEAGUE_NORTH_POKECENTER_1F */],
  },
  {
    key: 'volkner-flint',
    done: { var: 16513 /* FIGHT_AREA_STATE */, min: 2 },
    ready: [{ flag: 2404 /* GAME_COMPLETED */ }],
    // Con la Pokédex Nacional, el paso se abre en esta misma escena; sin ella, lo abre después Serbal al darla. El Poké Radar viene con ella.
    steps: [{ unless: { flag: 660 /* HIDE_FIGHT_AREA_BLOCKADE */ }, when: { item: 431 /* POKE_RADAR */ }, set: [660 /* HIDE_FIGHT_AREA_BLOCKADE */] }],
    set: [482 /* HIDE_FIGHT_AREA_BATTLERS_AND_SPECTATORS */, 483 /* HIDE_FIGHT_AREA_PALMER */, 467 /* HIDE_FIGHT_AREA_RIVAL */, 468 /* HIDE_FIGHT_AREA_BUCK */],
    vars: [[16513 /* FIGHT_AREA_STATE */, 2]],
    awayFrom: [188 /* FIGHT_AREA */, 471 /* ROUTE_230 */],
  },
  {
    key: 'mars-jupiter-stark',
    done: { var: 16557 /* STARK_MOUNTAIN_ROOM_1_STATE */, min: 1 },
    ready: [{ flag: 2404 /* GAME_COMPLETED */ }],
    set: [559 /* HIDE_STARK_MOUNTAIN_ROOM_1_TEAM_GALACTIC */],
    vars: [[16557 /* STARK_MOUNTAIN_ROOM_1_STATE */, 1]],
    awayFrom: [263 /* STARK_MOUNTAIN_ROOM_1 */],
  },
];
