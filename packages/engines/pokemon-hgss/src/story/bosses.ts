// Los jefes de HeartGold/SoulSilver y lo que el juego hace al vencerlos (ADR 0030). Es dato del juego, igual en todas
// sus versiones: sale de los guiones de github.com/pret/pokeheartgold (los nombres de cada número van al lado) y se
// contrastó con lo que hace LinkCable. Va en el orden de la historia, que es en el que se dan.

export interface Boss {
  /** Su clave en la red: no cambia nunca. */
  key: string;
  /** Su nombre en la interfaz. */
  name: string;
  /** Sus números de entrenador: el juego marca como vencido a cualquiera de ellos. */
  trainers: number[];
  /** La medalla: su bit (0 a 7 en Johto, 8 a 15 en Kanto) y su nombre. */
  badge?: { bit: number; name: string };
  /** La MT que da, con la marca de que ya la ha dado. */
  tm?: { item: number; flag: number; name: string };
  /** Los entrenadores de su gimnasio: el juego los da por vencidos al ganarle. */
  gym: number[];
  /** Marcas que el juego pone y quita. */
  set: number[];
  clear: number[];
  /** Variables de la historia y el valor que alcanzan: solo suben, nunca bajan. */
  vars: [number, number][];
  /** Variables que cuentan medallas: se les suma uno. */
  add: number[];
  /** Después de sumar: si una variable vale tanto, se pone otra (con la tercera medalla, el Team Rocket toma la Torre Radio). */
  then?: { if: [number, number]; set: [number, number] };
  /** Mientras el jugador esté en uno de estos mapas no se da: cambiaría una escena que tiene delante. */
  awayFrom: number[];
}

// prettier-ignore
export const BOSSES: readonly Boss[] = [
  {
    key: 'gym-falkner',
    name: 'Pegaso',
    trainers: [20],
    badge: { bit: 0, name: 'Medalla Céfiro' },
    tm: { item: 378, flag: 115, name: 'MT51' },
    gym: [29 /* BIRD_KEEPER_GS_ROD */, 50 /* BIRD_KEEPER_GS_ABE */],
    set: [402 /* FLAG_UNK_192 */, 244 /* FLAG_UNK_0F4 */, 403 /* FLAG_HIDE_WIFI_CLUB_CLOSED_LADY */],
    clear: [741 /* FLAG_HIDE_NEW_BARK_FRIENDS_ROOM_FRIEND */],
    vars: [[16500, 1] /* VAR_SCENE_VIOLET_CITY_OW */, [16648, 6] /* VAR_SCENE_ELMS_LAB */],
    add: [],
    awayFrom: [73 /* MAP_VIOLET */, 61 /* MAP_NEW_BARK_ELMS_LAB_1F */],
  },
  {
    key: 'gym-bugsy',
    name: 'Antón',
    trainers: [21],
    badge: { bit: 1, name: 'Medalla Colmena' },
    tm: { item: 416, flag: 127, name: 'MT89' },
    gym: [68 /* BUG_CATCHER_AL */, 67 /* BUG_CATCHER_BENNY */, 69 /* BUG_CATCHER_JOSH */, 10 /* TWINS_AMY_AND_MIMI */],
    set: [],
    clear: [],
    vars: [],
    add: [],
    awayFrom: [],
  },
  {
    key: 'gym-whitney',
    name: 'Blanca',
    trainers: [30],
    badge: { bit: 2, name: 'Medalla Planicie' },
    tm: { item: 372, flag: 133, name: 'MT45' },
    gym: [22 /* LASS_CARRIE */, 71 /* LASS_CATHY */, 5 /* BEAUTY_VICTORIA */, 70 /* BEAUTY_SAMANTHA */],
    set: [548 /* FLAG_HIDE_PARK_SOUTH_GATE_POKEATHLON_ENTHUSIASTS_LOCKED */, 2456 /* FLAG_UNK_998 */],
    clear: [547 /* FLAG_HIDE_PARK_SOUTH_GATE_POKEATHLON_ENTHUSIASTS_UNLOCKED */, 132 /* FLAG_UNK_084 */],
    vars: [[16650, 2] /* VAR_UNK_410A */, [16602, 1] /* VAR_UNK_40DA */],
    add: [],
    awayFrom: [],
  },
  {
    key: 'gym-morty',
    name: 'Morti',
    trainers: [31],
    badge: { bit: 3, name: 'Medalla Niebla' },
    tm: { item: 357, flag: 166, name: 'MT30' },
    gym: [],
    set: [2456 /* FLAG_UNK_998 */],
    clear: [],
    vars: [],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    awayFrom: [],
  },
  {
    key: 'gym-chuck',
    name: 'Aníbal',
    trainers: [34],
    badge: { bit: 4, name: 'Medalla Tormenta' },
    tm: { item: 328, flag: 186, name: 'MT01' },
    gym: [156 /* BLACK_BELT_YOSHI */, 157 /* BLACK_BELT_LAO */, 251 /* BLACK_BELT_NOB */, 159 /* BLACK_BELT_LUNG */],
    set: [],
    clear: [],
    vars: [[16662, 1] /* VAR_UNK_4116 */],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    then: { if: [16692, 3], set: [16503, 1] } /* VAR_MIDGAME_BADGES == 3 → VAR_SCENE_ROCKET_TAKEOVER */,
    awayFrom: [],
  },
  {
    key: 'gym-jasmine',
    name: 'Yasmina',
    trainers: [33],
    badge: { bit: 5, name: 'Medalla Mineral' },
    tm: { item: 350, flag: 194, name: 'MT23' },
    gym: [],
    set: [],
    clear: [],
    vars: [],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    then: { if: [16692, 3], set: [16503, 1] } /* VAR_MIDGAME_BADGES == 3 → VAR_SCENE_ROCKET_TAKEOVER */,
    awayFrom: [],
  },
  {
    key: 'gym-pryce',
    name: 'Fredo',
    trainers: [32],
    badge: { bit: 6, name: 'Medalla Glaciar' },
    tm: { item: 334, flag: 210, name: 'MT07' },
    gym: [482 /* BOARDER_DEANDRE */, 484 /* BOARDER_GERARDO */, 481 /* SKIER_JILL */, 480 /* SKIER_DIANA */, 483 /* BOARDER_PATTON */],
    set: [],
    clear: [],
    vars: [],
    add: [16692 /* VAR_MIDGAME_BADGES */],
    then: { if: [16692, 3], set: [16503, 1] } /* VAR_MIDGAME_BADGES == 3 → VAR_SCENE_ROCKET_TAKEOVER */,
    awayFrom: [],
  },
  {
    key: 'gym-clair',
    name: 'Débora',
    trainers: [35],
    badge: { bit: 7, name: 'Medalla Dragón' },
    tm: { item: 386, flag: 218, name: 'MT59' },
    gym: [110 /* ACE_TRAINER_M_PAULO */, 112 /* ACE_TRAINER_M_CODY */, 111 /* ACE_TRAINER_M_MIKE */, 119 /* ACE_TRAINER_F_FRAN */, 117 /* ACE_TRAINER_F_LOLA */],
    set: [209 /* FLAG_UNK_0D1 */, 514 /* FLAG_HIDE_BLACKTHORN_DEN_GUARD_INFRONT */, 2456 /* FLAG_UNK_998 */, 234 /* FLAG_UNK_0EA */, 741 /* FLAG_HIDE_NEW_BARK_FRIENDS_ROOM_FRIEND */],
    clear: [515 /* FLAG_HIDE_BLACKTHRON_DEN_GUARD_ASIDE */, 521 /* FLAG_HIDE_VICTORY_ROAD_CLAIR */, 422 /* FLAG_HIDE_ELMS_LAB_FRIEND */],
    vars: [[16580, 1] /* VAR_UNK_40C4 */, [16579, 1] /* VAR_UNK_40C3 */, [16507, 1] /* VAR_UNK_407B */, [16648, 8] /* VAR_SCENE_ELMS_LAB */, [16513, 1] /* VAR_SCENE_NEW_BARK_EAST_EXIT */],
    add: [],
    awayFrom: [61 /* MAP_NEW_BARK_ELMS_LAB_1F */, 60 /* MAP_NEW_BARK */],
  },
  {
    key: 'gym-lt-surge',
    name: 'Lt. Surge',
    trainers: [255],
    badge: { bit: 10, name: 'Medalla Trueno' },
    tm: { item: 361, flag: 385, name: 'MT34' },
    gym: [232 /* GUITARIST_VINCENT */, 337 /* GENTLEMAN_GREGORY */, 396 /* JUGGLER_HORTON */],
    set: [794 /* FLAG_HIDE_VERMILION_GYM_STOPS */],
    clear: [],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-sabrina',
    name: 'Sabrina',
    trainers: [258],
    badge: { bit: 13, name: 'Medalla Pantano' },
    tm: { item: 375, flag: 386, name: 'MT48' },
    gym: [230 /* PSYCHIC_M_FRANKLIN */, 415 /* PSYCHIC_M_JARED */, 368 /* MEDIUM_REBECCA */, 369 /* MEDIUM_DARCY */],
    set: [2456 /* FLAG_UNK_998 */],
    clear: [],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-misty',
    name: 'Misty',
    trainers: [254],
    badge: { bit: 9, name: 'Medalla Cascada' },
    tm: { item: 330, flag: 384, name: 'MT03' },
    gym: [297 /* SWIMMER_F_DIANA */, 298 /* SWIMMER_F_BRIANA */, 678 /* SWIMMER_F_JOY */, 676 /* SAILOR_PARKER */, 677 /* SAILOR_EDDIE */],
    set: [],
    clear: [],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-erika',
    name: 'Erika',
    trainers: [256],
    badge: { bit: 11, name: 'Medalla Arcoíris' },
    tm: { item: 346, flag: 292, name: 'MT19' },
    gym: [326 /* TWINS_JO_AND_ZOE */, 356 /* LASS_MICHELLE */, 336 /* PICNICKER_TANYA */, 346 /* BEAUTY_JULIA */],
    set: [],
    clear: [],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-janine',
    name: 'Sachiko',
    trainers: [257],
    badge: { bit: 12, name: 'Medalla Alma' },
    tm: { item: 411, flag: 301, name: 'MT84' },
    gym: [83 /* PICNICKER_CINDY */, 84 /* CAMPER_BARRY */, 136 /* LASS_LINDA */, 183 /* LASS_ALICE */],
    set: [],
    clear: [],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-brock',
    name: 'Brock',
    trainers: [253],
    badge: { bit: 8, name: 'Medalla Roca' },
    tm: { item: 407, flag: 383, name: 'MT80' },
    gym: [308 /* CAMPER_JERRY */, 685 /* HIKER_EDWIN */],
    set: [],
    clear: [],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-blaine',
    name: 'Blaine',
    trainers: [259],
    badge: { bit: 14, name: 'Medalla Volcán' },
    tm: { item: 377, flag: 381, name: 'MT50' },
    gym: [],
    set: [613 /* FLAG_UNK_265 */, 665 /* FLAG_HIDE_ROUTE_19_WORKMEN_CLOSED */, 319 /* FLAG_UNK_13F */, 320 /* FLAG_UNK_140 */, 316 /* FLAG_UNK_13C */],
    clear: [666 /* FLAG_HIDE_ROUTE_19_WORKMEN_OPEN */],
    vars: [],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
  {
    key: 'gym-blue',
    name: 'Azul',
    trainers: [261],
    badge: { bit: 15, name: 'Medalla Tierra' },
    tm: { item: 419, flag: 382, name: 'MT92' },
    gym: [681 /* ACE_TRAINER_M_ARABELLA */, 683 /* ACE_TRAINER_F_SALMA */, 682 /* ACE_TRAINER_M_BONITA */, 684 /* DOUBLE_TEAM_ELAN_AND_IDA */],
    set: [2456 /* FLAG_UNK_998 */, 2431 /* FLAG_UNK_97F */, 783 /* FLAG_HIDE_CERULEAN_CITY_MAN_OUTSIDE_CAVE */],
    clear: [663 /* FLAG_HIDE_ROUTE_10_ZAPDOS */],
    vars: [[16534, 1] /* VAR_UNK_4096 */],
    add: [16693 /* VAR_UNK_4135 */],
    awayFrom: [],
  },
];
