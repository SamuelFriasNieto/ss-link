// Los jefes de HeartGold/SoulSilver y lo que el juego hace al vencerlos (ADR 0030 y 0053). Es dato del juego, igual en
// todas sus versiones: sale de los guiones de github.com/pret/pokeheartgold (los nombres de cada número van al lado) y se
// contrastó con lo que hace LinkCable. Va en el orden de la historia, que es en el que se dan.

/** Algo que la partida cumple: una medalla, una marca puesta o una variable que ha llegado a un valor. */
export type Condition = { badge: number } | { flag: number } | { var: number; min: number };

/** Lo que el juego cambia en la partida. */
export interface Changes {
  /** Marcas que pone y quita. */
  set?: number[];
  clear?: number[];
  /** Variables de la historia y el valor que alcanzan: solo suben, nunca bajan (salvo en `then`). */
  vars?: [number, number][];
  /** Variables que cuentan medallas: se les suma uno. */
  add?: number[];
  /**
   * Al final: si una variable vale justo eso, se pone otra, como hace el juego (con la tercera medalla, el Team Rocket
   * prepara la toma). Es lo único que puede bajar una variable.
   */
  then?: { if: [number, number]; set: [number, number] };
  /** Objetos clave que da. Si ya los tiene, no se repiten. */
  items?: { item: number; name: string }[];
}

export interface Boss extends Changes {
  /** Su clave en la red: no cambia nunca. */
  key: string;
  /** Su nombre en la interfaz, para decir «ha vencido a…». */
  name: string;
  /** Un líder: su medalla, por su bit (0 a 7 en Johto, 8 a 15 en Kanto), que es también lo que dice que está vencido. */
  badge?: { bit: number; name: string };
  /**
   * Los demás: en qué se nota que está vencido. El juego solo marca como vencidos a los entrenadores corrientes, así que
   * depende de lo que deja cada escena.
   */
  done?: Condition;
  /**
   * Hasta que la partida no cumple esto, espera: es el momento en que el juego ya la enfrentaría a él. Antes, se saltaría
   * pasos que hacen falta (en el teatro de las chicas kimono dan Surf), o el propio juego volvería a poner la escena.
   * Tiene que cumplirlo todo.
   */
  ready?: Condition[];
  /** La MT que da, con la marca de que ya la ha dado. */
  tm?: { item: number; flag: number; name: string };
  /** Los entrenadores de su gimnasio: el juego los da por vencidos al ganarle a él. */
  gym?: number[];
  /**
   * Pasos que la partida puede tener o no hechos: los que el juego pone entre llegar al jefe y pelear, y los que dependen
   * de otra cosa. Cada uno solo se aplica si falta (`unless`) y, si lo dice, si se cumple su condición (`when`).
   */
  steps?: (Changes & { unless: Condition; when?: Condition })[];
  /** Lo que solo pasa en HeartGold o en SoulSilver, según de cuál sea la partida que lo recibe. */
  hg?: Changes;
  ss?: Changes;
  /**
   * Mientras el jugador esté en uno de estos mapas no se da: donde está él, y donde salta una escena que deja lista. El mapa
   * solo crea a los personajes al cargarse, y una escena con alguien que falta puede colgar el juego.
   */
  awayFrom: number[];
}

// prettier-ignore
export const BOSSES: readonly Boss[] = [
  {
    key: 'gym-falkner',
    name: 'Pegaso',
    ready: [{ var: 16648 /* SCENE_ELMS_LAB: Elm ya tiene el Huevo Misterioso */, min: 4 }],
    badge: { bit: 0, name: 'Medalla Céfiro' },
    tm: { item: 378, flag: 115, name: 'MT51' },
    gym: [29 /* BIRD_KEEPER_GS_ROD */, 50 /* BIRD_KEEPER_GS_ABE */],
    set: [402 /* FLAG_UNK_192 */, 244 /* FLAG_UNK_0F4 */, 403 /* FLAG_HIDE_WIFI_CLUB_CLOSED_LADY */],
    clear: [741 /* FLAG_HIDE_NEW_BARK_FRIENDS_ROOM_FRIEND */],
    vars: [[16500, 1] /* VAR_SCENE_VIOLET_CITY_OW */, [16648, 6] /* VAR_SCENE_ELMS_LAB */],
    awayFrom: [73 /* MAP_VIOLET */, 61 /* MAP_NEW_BARK_ELMS_LAB_1F */],
  },
  {
    key: 'rocket-well',
    name: 'Protón en el Pozo Slowpoke',
    done: { flag: 123 /* BEAT_AZALEA_ROCKETS */ },
    ready: [{ var: 16512 /* UNK_4080 */, min: 1 }],
    set: [123 /* BEAT_AZALEA_ROCKETS */, 415 /* UNK_19F: quien corta el paso al pozo */, 119 /* UNK_077: César ya fue al pozo */, 425 /* UNK_1A9 */, 426 /* UNK_1AA */, 469 /* UNK_1D5 */, 428 /* UNK_1AC */],
    clear: [414 /* UNK_19E */, 427 /* HIDE_AZALEA_SLOWPOKES */, 429 /* HIDE_ILEX_APPRENTICE */, 423 /* HIDE_FARFETCHD_1_LOST */, 424 /* HIDE_FARFETCHD_2_LOST */],
    vars: [[16501 /* UNK_4075 */, 1], [16512 /* UNK_4080 */, 2], [16537 /* FARFETCHD1_STICKS1 */, 1], [16539 /* FARFETCHD1_STICKS2 */, 1], [16542 /* FARFETCHD2_STICKS4 */, 1], [16628 /* UNK_40F4 */, 1]],
    awayFrom: [74 /* AZALEA */, 164 /* AZALEA_KURT_HOUSE */, 114 /* SLOWPOKE_WELL_ENTRANCE */, 177 /* SLOWPOKE_WELL_B1F */, 181 /* SLOWPOKE_WELL_B2F */, 117 /* ILEX_FOREST */],
  },
  {
    key: 'gym-bugsy',
    name: 'Antón',
    badge: { bit: 1, name: 'Medalla Colmena' },
    tm: { item: 416, flag: 127, name: 'MT89' },
    gym: [68 /* BUG_CATCHER_AL */, 67 /* BUG_CATCHER_BENNY */, 69 /* BUG_CATCHER_JOSH */, 10 /* TWINS_AMY_AND_MIMI */],
    awayFrom: [],
  },
  {
    key: 'rival-azalea',
    name: 'vuestro rival en Pueblo Azalea',
    done: { var: 16501 /* UNK_4075 */, min: 2 },
    ready: [{ var: 16501 /* UNK_4075 */, min: 1 }],
    vars: [[16501 /* UNK_4075 */, 2]],
    awayFrom: [74 /* AZALEA */],
  },
  {
    key: 'gym-whitney',
    name: 'Blanca',
    badge: { bit: 2, name: 'Medalla Planicie' },
    tm: { item: 372, flag: 133, name: 'MT45' },
    gym: [22 /* LASS_CARRIE */, 71 /* LASS_CATHY */, 5 /* BEAUTY_VICTORIA */, 70 /* BEAUTY_SAMANTHA */],
    set: [548 /* FLAG_HIDE_PARK_SOUTH_GATE_POKEATHLON_ENTHUSIASTS_LOCKED */, 2456 /* FLAG_UNK_998 */],
    clear: [547 /* FLAG_HIDE_PARK_SOUTH_GATE_POKEATHLON_ENTHUSIASTS_UNLOCKED */, 132 /* FLAG_UNK_084 */],
    vars: [[16650, 2] /* VAR_UNK_410A */, [16602, 1] /* VAR_UNK_40DA */],
    awayFrom: [],
  },
  {
    key: 'rival-burned-tower',
    name: 'vuestro rival en la Torre Quemada',
    done: { var: 16550 /* UNK_40A6 */, min: 1 },
    set: [454 /* HIDE_BURNED_TOWER_1F_RIVAL */],
    vars: [[16550 /* UNK_40A6 */, 1]],
    awayFrom: [7 /* BURNED_TOWER_1F */],
  },
  {
    key: 'gym-morty',
    name: 'Morti',
    badge: { bit: 3, name: 'Medalla Niebla' },
    tm: { item: 357, flag: 166, name: 'MT30' },
    set: [2456 /* FLAG_UNK_998 */],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    awayFrom: [],
  },
  {
    key: 'gym-chuck',
    name: 'Aníbal',
    badge: { bit: 4, name: 'Medalla Tormenta' },
    tm: { item: 328, flag: 186, name: 'MT01' },
    gym: [156 /* BLACK_BELT_YOSHI */, 157 /* BLACK_BELT_LAO */, 251 /* BLACK_BELT_NOB */, 159 /* BLACK_BELT_LUNG */],
    vars: [[16662, 1] /* VAR_UNK_4116 */],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    then: { if: [16692, 3], set: [16503, 1] } /* VAR_MIDGAME_BADGES == 3 → VAR_SCENE_ROCKET_TAKEOVER */,
    awayFrom: [75 /* CIANWOOD */],
  },
  {
    key: 'gym-jasmine',
    name: 'Yasmina',
    badge: { bit: 5, name: 'Medalla Mineral' },
    tm: { item: 350, flag: 194, name: 'MT23' },
    add: [16692 /* VAR_MIDGAME_BADGES */],
    then: { if: [16692, 3], set: [16503, 1] } /* VAR_MIDGAME_BADGES == 3 → VAR_SCENE_ROCKET_TAKEOVER */,
    awayFrom: [],
  },
  {
    key: 'rocket-hideout',
    name: 'Atenea en la guarida de Pueblo Caoba',
    done: { var: 16556 /* UNK_40AC */, min: 9 },
    ready: [{ var: 16552 /* UNK_40A8 */, min: 1 }],
    set: [504 /* HIDE_MAHOGANY_SHOP_LANCE */, 486 /* HIDE_ROCKET_HIDEOUT_B3F_LANCE */, 509 /* HIDE_ROCKET_HIDEOUT_B3F_RIVAL */, 640 /* HIDE_ROCKET_HIDEOUT_B3F_GIOVANNI */, 500 /* HIDE_ROCKET_HIDEOUT_B3F_PETREL */, 586 /* HIDE_ROCKET_HIDEOUT_B3F_MURKROW_1 */, 588 /* HIDE_ROCKET_HIDEOUT_B3F_MURKROW_2 */, 587 /* HIDE_ROCKET_HIDEOUT_B2F_MURKROW_1 */, 589 /* HIDE_ROCKET_HIDEOUT_B2F_MURKROW_2 */, 594 /* HIDE_ROCKET_HIDEOUT_B2F_MURKROW_3 */, 211 /* UNK_0D3 */, 499 /* HIDE_ROCKET_HIDEOUT_B2F_ARIANA */, 498 /* HIDE_MAHOGANY_SHOP_SHADY_SALESMAN */, 488 /* UNK_1E8 */, 2456 /* UNK_998 */],
    clear: [485 /* UNK_1E5 */],
    vars: [[16552 /* UNK_40A8 */, 2], [16556 /* UNK_40AC */, 9], [16553 /* UNK_40A9 */, 4]],
    awayFrom: [116 /* MAHOGANY_SOUVENIR_SHOP */, 247 /* TEAM_ROCKET_HEADQUARTERS_B1F */, 248 /* TEAM_ROCKET_HEADQUARTERS_B2F */, 249 /* TEAM_ROCKET_HEADQUARTERS_B3F */],
  },
  {
    key: 'gym-pryce',
    name: 'Fredo',
    badge: { bit: 6, name: 'Medalla Glaciar' },
    tm: { item: 334, flag: 210, name: 'MT07' },
    gym: [482 /* BOARDER_DEANDRE */, 484 /* BOARDER_GERARDO */, 481 /* SKIER_JILL */, 480 /* SKIER_DIANA */, 483 /* BOARDER_PATTON */],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    then: { if: [16692, 3], set: [16503, 1] } /* VAR_MIDGAME_BADGES == 3 → VAR_SCENE_ROCKET_TAKEOVER */,
    awayFrom: [],
  },
  {
    key: 'rival-goldenrod-tunnel',
    name: 'vuestro rival en el Túnel Trigal',
    done: { var: 16544 /* UNK_40A0 */, min: 1 },
    vars: [[16544 /* UNK_40A0 */, 1]],
    awayFrom: [201 /* GOLDENROD_TUNNEL_B2F */],
  },
  {
    key: 'rocket-radio-tower',
    name: 'Atlas en la Torre Radio',
    done: { var: 16503 /* SCENE_ROCKET_TAKEOVER */, min: 5 },
    ready: [{ var: 16503 /* SCENE_ROCKET_TAKEOVER */, min: 4 }],
    steps: [
      {
        unless: { var: 16615 /* UNK_40E7 */, min: 2 },
        clear: [567 /* HIDE_UNDERGROUND_KIMONO_GIRL */],
        vars: [[16615 /* UNK_40E7 */, 2]],
        items: [{ item: 476 /* BASEMENT_KEY */, name: 'la Llave Sótano' }],
      },
      {
        unless: { flag: 449 /* UNK_1C1: el director ya no está en el almacén */ },
        set: [449 /* UNK_1C1 */],
        items: [{ item: 475 /* CARD_KEY */, name: 'la Llave Magnética' }],
      },
    ],
    set: [198 /* BEAT_RADIO_TOWER_ROCKETS */, 711 /* HIDE_RADIO_TOWER_5F_PETREL_REVEALED */, 512 /* HIDE_BLACKTHORN_GYM_GUARD_INFRONT */, 2456 /* UNK_998 */, 2429 /* UNK_97D */],
    clear: [2459 /* ROCKET_TAKEOVER_ACTIVE */, 710 /* HIDE_RADIO_TOWER_5F_OFFICE_DIRECTOR */, 487 /* HIDE_MAHOGANY_SHOP_SALESWOMAN */, 513 /* HIDE_BLACKTHORN_GYM_GUARD_ASIDE */],
    vars: [[16503 /* SCENE_ROCKET_TAKEOVER */, 5], [16506 /* UNK_407A */, 1]],
    then: { if: [16632 /* UNK_40F8 */, 2], set: [16632 /* UNK_40F8 */, 0] },
    hg: {
      set: [147 /* UNK_093 */],
      items: [{ item: 483 /* RAINBOW_WING */, name: 'el Ala Arcoíris' }],
    },
    ss: {
      set: [148 /* UNK_094 */],
      items: [{ item: 482 /* SILVER_WING */, name: 'el Ala Plateada' }],
    },
    awayFrom: [112 /* GOLDENROD_RADIO_TOWER_1F */, 186 /* GOLDENROD_RADIO_TOWER_2F */, 187 /* GOLDENROD_RADIO_TOWER_3F */, 188 /* GOLDENROD_RADIO_TOWER_4F */, 189 /* GOLDENROD_RADIO_TOWER_5F */, 190 /* GOLDENROD_RADIO_TOWER_OBSERVATION_DECK */, 447 /* GOLDENROD_RADIO_TOWER_ELEVATOR */, 118 /* GOLDENROD_TUNNEL_1F */, 199 /* GOLDENROD_TUNNEL_B1F */],
  },
  {
    key: 'gym-clair',
    name: 'Débora',
    ready: [{ flag: 198 /* BEAT_RADIO_TOWER_ROCKETS */ }, { var: 16652 /* UNK_410C: en el teatro ya han dado la MO03, Surf */, min: 3 }],
    badge: { bit: 7, name: 'Medalla Dragón' },
    tm: { item: 386, flag: 218, name: 'MT59' },
    gym: [110 /* ACE_TRAINER_M_PAULO */, 112 /* ACE_TRAINER_M_CODY */, 111 /* ACE_TRAINER_M_MIKE */, 119 /* ACE_TRAINER_F_FRAN */, 117 /* ACE_TRAINER_F_LOLA */],
    set: [521 /* FLAG_HIDE_VICTORY_ROAD_CLAIR (ya no espera en la guarida) */, 209 /* FLAG_UNK_0D1 */, 514 /* FLAG_HIDE_BLACKTHORN_DEN_GUARD_INFRONT */, 2456 /* FLAG_UNK_998 */, 234 /* FLAG_UNK_0EA */, 741 /* FLAG_HIDE_NEW_BARK_FRIENDS_ROOM_FRIEND */],
    clear: [515 /* FLAG_HIDE_BLACKTHRON_DEN_GUARD_ASIDE */, 422 /* FLAG_HIDE_ELMS_LAB_FRIEND */],
    vars: [[16580, 2] /* VAR_UNK_40C4 */, [16579, 1] /* VAR_UNK_40C3 */, [16507, 1] /* VAR_UNK_407B */, [16648, 8] /* VAR_SCENE_ELMS_LAB */, [16513, 1] /* VAR_SCENE_NEW_BARK_EAST_EXIT */],
    awayFrom: [61 /* MAP_NEW_BARK_ELMS_LAB_1F */, 60 /* MAP_NEW_BARK */, 89 /* BLACKTHORN */, 125 /* DRAGONS_DEN_ENTRANCE */, 253 /* DRAGONS_DEN */, 288 /* DRAGONS_DEN_SHRINE */],
  },
  {
    key: 'kimono-girls',
    name: 'las chicas kimono',
    done: { var: 16652 /* UNK_410C */, min: 6 },
    ready: [{ var: 16652 /* UNK_410C */, min: 4 }],
    set: [572 /* HIDE_DANCE_STUDIO_KIMONO_GIRLS */, 576 /* HIDE_DANCE_STUDIO_LITTLE_GIRL */],
    vars: [[16652 /* UNK_410C */, 6], [16634 /* UNK_40FA */, 1]],
    hg: {
      set: [259 /* UNK_103 */],
      clear: [580 /* HIDE_BELL_TOWER_SUMMIT_KIMONO_GIRLS */],
      items: [{ item: 474 /* CLEAR_BELL */, name: 'la Campana Clara' }],
    },
    ss: {
      set: [260 /* UNK_104 */],
      clear: [581 /* HIDE_WHIRL_ISLANDS_BOTTOM_KIMONO_GIRLS */],
      items: [{ item: 503 /* TIDAL_BELL */, name: 'la Campana Oleaje' }],
    },
    awayFrom: [86 /* ECRUTEAK_DANCE_THEATER */, 244 /* WHIRL_ISLANDS_B3F_LUGIA_CAVE */, 340 /* BELL_TOWER_ROOF */],
  },
  {
    key: 'rival-victory-road',
    name: 'vuestro rival en la Calle Victoria',
    done: { var: 16581 /* UNK_40C5 */, min: 1 },
    set: [522 /* HIDE_VICTORY_ROAD_RIVAL */],
    vars: [[16581 /* UNK_40C5 */, 1]],
    awayFrom: [179 /* VICTORY_ROAD_3F */],
  },
  {
    key: 'gym-lt-surge',
    name: 'Lt. Surge',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 10, name: 'Medalla Trueno' },
    tm: { item: 361, flag: 385, name: 'MT34' },
    gym: [232 /* GUITARIST_VINCENT */, 337 /* GENTLEMAN_GREGORY */, 396 /* JUGGLER_HORTON */],
    set: [794 /* FLAG_HIDE_VERMILION_GYM_STOPS */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-sabrina',
    name: 'Sabrina',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 13, name: 'Medalla Pantano' },
    tm: { item: 375, flag: 386, name: 'MT48' },
    gym: [230 /* PSYCHIC_M_FRANKLIN */, 415 /* PSYCHIC_M_JARED */, 368 /* MEDIUM_REBECCA */, 369 /* MEDIUM_DARCY */],
    set: [2456 /* FLAG_UNK_998 */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-misty',
    name: 'Misty',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    steps: [
      {
        when: { flag: 333 /* UNK_14D: ya ha visto a Suicune en la Ruta 14 */ },
        unless: { var: 16521 /* SCENE_ROUTE_25 */, min: 1 },
        clear: [673 /* HIDE_ROUTE_25_SUICUNE */],
        vars: [[16521 /* SCENE_ROUTE_25 */, 1]],
      },
    ],
    badge: { bit: 9, name: 'Medalla Cascada' },
    tm: { item: 330, flag: 384, name: 'MT03' },
    gym: [297 /* SWIMMER_F_DIANA */, 298 /* SWIMMER_F_BRIANA */, 678 /* SWIMMER_F_JOY */, 676 /* SAILOR_PARKER */, 677 /* SAILOR_EDDIE */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [29 /* ROUTE_25 */],
  },
  {
    key: 'gym-erika',
    name: 'Erika',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 11, name: 'Medalla Arcoíris' },
    tm: { item: 346, flag: 292, name: 'MT19' },
    gym: [326 /* TWINS_JO_AND_ZOE */, 356 /* LASS_MICHELLE */, 336 /* PICNICKER_TANYA */, 346 /* BEAUTY_JULIA */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-janine',
    name: 'Sachiko',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 12, name: 'Medalla Alma' },
    tm: { item: 411, flag: 301, name: 'MT84' },
    gym: [83 /* PICNICKER_CINDY */, 84 /* CAMPER_BARRY */, 136 /* LASS_LINDA */, 183 /* LASS_ALICE */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-brock',
    name: 'Brock',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 8, name: 'Medalla Roca' },
    tm: { item: 407, flag: 383, name: 'MT80' },
    gym: [308 /* CAMPER_JERRY */, 685 /* HIKER_EDWIN */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'rival-mt-moon',
    name: 'vuestro rival en el Mt. Moon',
    done: { var: 16629 /* UNK_40F5 */, min: 1 },
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    set: [604 /* UNK_25C */, 227 /* UNK_0E3 */],
    clear: [736 /* HIDE_DRAGONS_DEN_RIVAL */],
    vars: [[16636 /* UNK_40FC */, 1], [16629 /* UNK_40F5 */, 1]],
    awayFrom: [107 /* MOUNT_MOON */, 125 /* DRAGONS_DEN_ENTRANCE */, 253 /* DRAGONS_DEN */, 288 /* DRAGONS_DEN_SHRINE */],
  },
  {
    key: 'gym-blaine',
    name: 'Blaine',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 14, name: 'Medalla Volcán' },
    tm: { item: 377, flag: 381, name: 'MT50' },
    set: [613 /* FLAG_UNK_265 */, 665 /* FLAG_HIDE_ROUTE_19_WORKMEN_CLOSED */, 319 /* FLAG_UNK_13F */, 320 /* FLAG_UNK_140 */, 316 /* FLAG_UNK_13C */],
    clear: [666 /* FLAG_HIDE_ROUTE_19_WORKMEN_OPEN */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-blue',
    name: 'Azul',
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    badge: { bit: 15, name: 'Medalla Tierra' },
    tm: { item: 419, flag: 382, name: 'MT92' },
    gym: [681 /* ACE_TRAINER_M_ARABELLA */, 683 /* ACE_TRAINER_F_SALMA */, 682 /* ACE_TRAINER_M_BONITA */, 684 /* DOUBLE_TEAM_ELAN_AND_IDA */],
    set: [2456 /* FLAG_UNK_998 */, 2431 /* FLAG_UNK_97F */, 783 /* FLAG_HIDE_CERULEAN_CITY_MAN_OUTSIDE_CAVE */],
    clear: [663 /* FLAG_HIDE_ROUTE_10_ZAPDOS */],
    vars: [[16534, 1] /* VAR_UNK_4096 */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [50 /* VIRIDIAN */],
  },
  {
    key: 'red',
    name: 'Rojo',
    done: { var: 16637 /* UNK_40FD */, min: 1 },
    ready: [{ flag: 2404 /* GAME_CLEAR */ }],
    set: [607 /* UNK_25F */],
    vars: [[16637 /* UNK_40FD */, 1]],
    steps: [
      {
        unless: { var: 16689 /* UNK_4131 */, min: 1 },
        clear: [766 /* HIDE_OAKS_LAB_BULBASAUR_BALL */, 768 /* HIDE_OAKS_LAB_CHARMANDER_BALL */, 767 /* HIDE_OAKS_LAB_SQUIRTLE_BALL */],
        vars: [[16689 /* UNK_4131 */, 1]],
      },
    ],
    awayFrom: [465 /* MOUNT_SILVER_CAVE_SUMMIT */, 505 /* PALLET_TOWN_OAKS_LAB */],
  },
];
