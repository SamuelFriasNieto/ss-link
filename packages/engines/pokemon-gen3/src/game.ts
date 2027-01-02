import type { EngineGame } from '@ss-link/core';

/** Los juegos del motor (ADR 0008 y 0062). La carátula es un JPEG porque WikiDex no la tiene en PNG. */
export const games: readonly EngineGame[] = [
  {
    id: 'emerald',
    name: 'Pokémon Esmeralda',
    prefixes: ['BPE'],
    coverUrl: 'https://images.wikidexcdn.net/mwuploads/wikidex/0/02/latest/20211108123052/Caratula_Esmeralda.jpg',
  },
];

/** Cómo son por dentro las estructuras del programa. Dónde empiezan, en `versions/*.json`. */
export const program = {
  world: 'emerald',
  /** En `main`: la rutina que dibuja la pantalla de ahora. */
  screen: 0x04,
  /** En `main`: la rutina de cada VBlank. Es nula mientras el juego cambia de sitio los bloques de la partida, y en algunas cargas. */
  vblank: 0x0c,
  /** En `main`: si se está en un combate. Lo demás del combate sigue en la memoria al acabar. */
  inBattle: { at: 0x439, bit: 0x02 },
  /** Lo que se mira de la clase de combate (`battleFlags`). */
  battle: {
    trainer: 0x08,
    /** Con un compañero, que lleva tus tres últimos huecos. */
    partner: 0x40,
    safari: 0x80,
    twoTrainers: 0x8000,
    /** Por cable, grabado, y grabado de uno por cable. */
    unreadable: 0x02 | 0x0100_0000 | 0x0200_0000,
    /** El rival no sale de la tabla de entrenadores: Torre Batalla, e-Reader, las demás salas del Frente, Colina Entrenador y base secreta. */
    otherTrainers: 0x100 | 0x800 | 0x3f_0000 | 0x0400_0000 | 0x0800_0000,
  },
  /** Los datos de cada combatiente. */
  battler: { size: 0x58, pid: 0x48 },
  /** En el primer bloque: la casilla (X e Y, de 16 bits con signo) y el mapa (grupo y número). */
  place: { at: 0x00, size: 6, x: 0, y: 2, group: 4, map: 5 },
  /** En el segundo bloque: un bit por especie, por su número de la Pokédex nacional. */
  dex: { size: 52, caught: 0x28, seen: 0x5c },
  /** Lo que cambia los salvajes, en el primer bloque. */
  wild: {
    /** Qué tabla tiene la Cueva Cambiante. */
    cave: 0x1418,
    /** El brote masivo que hay, y en el mismo trozo, su mapa (número y grupo), su nivel y su probabilidad. Sin especie, no hay. */
    outbreak: { at: 0x2b90, size: 0x12, map: 2, group: 3, level: 4, chance: 0x11 },
    /** De donde salen las casillas de Feebas: el número al azar de la moda de Pueblo Azuliza. */
    feebasSeed: 0x2e6a,
    /** El errante. El PID es cero hasta que sale, y al capturarlo o debilitarlo deja de estar activo. */
    roamer: { at: 0x31dc, size: 0x14, pid: 4, species: 8, level: 0x0c, active: 0x13 },
  },
  /** Los pasos que le quedan al Repelente, en el primer bloque: 250 como mucho, así que caben en su primer byte. */
  repel: 0x13de,
  /** Los objetos, en el primer bloque: las marcas de la partida, un bit cada una, y los árboles: su baya, su estado (el bit alto es otra cosa) y cuántas da. */
  items: {
    flags: { at: 0x1270, size: 0x12c },
    trees: { at: 0x169c, count: 128, row: 8, stage: 1, ripe: 5, yield: 4 },
  },
  /** La historia (ADR 0030). Las medallas y los entrenadores vencidos son marcas; las cantidades de la bolsa van con una clave. */
  story: {
    /** En el segundo bloque: el nombre, si es chica, el identificador y la clave, de la que cada cantidad usa la mitad baja. */
    profile: { size: 0xb0, name: 0x00, nameSize: 8, gender: 0x08, trainerId: 0x0a, key: 0xac },
    /** La bolsa, en el primero: cada hueco es un objeto y cuántos hay. */
    bag: {
      items: { at: 0x560, slots: 30 },
      key: { at: 0x5d8, slots: 30 },
      balls: { at: 0x650, slots: 16 },
      machines: { at: 0x690, slots: 64 },
      berries: { at: 0x790, slots: 46 },
    },
    /** Los del PC, sin clave. */
    pcItems: { at: 0x498, slots: 50 },
    vars: { at: 0x139c, first: 0x4000, count: 0x100 },
    /** La marca del entrenador 0 y la de la primera medalla. */
    trainerFlag: 0x500,
    badgeFlag: 0x867,
    /** Las cantidades que caben en un hueco. */
    most: { berries: 999, other: 99 },
  },
  /** El Frente de Batalla, en el segundo bloque: el nivel del reto (0, el 50; 1, el libre), el piso, y la racha en cada nivel. */
  frontier: { mode: 0xca9, floor: 0xcb2, pike: 0xe04, pyramid: 0xe1a },
} as const;

/**
 * La partida guardada: dos copias de catorce sectores, que giran de sitio en cada guardado. Detrás de los datos, cada sector lleva
 * qué trozo es, la suma de lo que ocupa ese trozo, una marca y cuántas veces se había guardado. El trozo 0 es el segundo
 * bloque de la memoria; del 1 al 4, el primero; y los demás, las cajas.
 */
export const savedGame = {
  copies: [0, 14],
  sectors: 14,
  sector: 0x1000,
  data: 0xf80,
  footer: { id: 0xff4, sum: 0xff6, mark: 0xff8, count: 0xffc },
  mark: 0x0801_2025,
  sizes: [0xf2c, 0xf80, 0xf80, 0xf80, 0xf08, 0xf80, 0xf80, 0xf80, 0xf80, 0xf80, 0xf80, 0xf80, 0xf80, 0x7d0],
  /** En el trozo 0: una clave al azar en Esmeralda, 0 en Rubí y Zafiro y 1 en Rojo Fuego y Verde Hoja. */
  key: 0xac,
  otherGames: [0, 1] as readonly number[],
} as const;

/** Las tablas de la ROM, iguales de forma en todas las versiones. */
export const cartridge = {
  /** Al principio de la ROM, el juego lleva una cabecera con punteros a sus datos, para otros programas. Dónde está cada uno. */
  tables: { icons: 0x138, iconPalettes: 0x13c, palettes: 0x140, moves: 0x148, species: 0x1bc, abilities: 0x1c0, items: 0x1c8, moveData: 0x1cc },
  /** Los nombres: cuántos hay, lo que ocupa cada fila y, al principio de ella, lo que ocupa el nombre con su final. */
  names: {
    move: { table: 'moves', count: 355, row: 13, width: 13 },
    ability: { table: 'abilities', count: 78, row: 13, width: 13 },
    item: { table: 'items', count: 377, row: 44, width: 14 },
  },
  /** Los entrenadores: cuántos hay, lo que ocupa cada uno y, en él, su nombre. */
  trainers: { table: 'trainers', count: 855, row: 0x28, at: 0x04, width: 12 },
  /** Los datos de un movimiento. */
  move: { row: 12, power: 1, type: 2, accuracy: 3, pp: 4 },
  /** En la cabecera de un mapa, sus eventos, sus guiones y su sitio. Los mapas van en `groups` listas seguidas y, detrás, la que lleva a ellas. */
  map: { groups: 34, events: 0x04, scripts: 0x08, section: 0x14 },
  /** Los eventos de un mapa: cuántos hay de cada clase, de un byte, y detrás, a cada lista. */
  events: {
    lists: 4,
    people: { list: 0, row: 24, x: 4, y: 6, movement: 9, tree: 14, script: 16, flag: 20 },
    steps: { list: 2, row: 16, script: 12 },
    /** En un oculto (`hidden`), en vez del guion van el objeto y su número entre los ocultos. */
    signs: { list: 3, row: 12, x: 0, y: 2, kind: 5, script: 8, item: 8, number: 10, scripts: 5, hidden: 7 },
    /** Cómo se mueve un árbol de bayas. */
    tree: 12,
  },
  /** La marca del primer oculto, la primera que no se borra al salir del mapa, y el objeto de la primera baya. */
  items: { hidden: 0x1f4, lasting: 0x20, berry: 133, berries: 43 },
  /** Los sitios: cuántos hay y, en su fila, el puntero al nombre. */
  place: { count: 213, row: 8, name: 4 },
  /** Los datos de las especies: cuántas hay y, en su fila, los dos objetos que puede llevar una salvaje. */
  species: { count: 412, row: 28, items: 0x0c },
  /**
   * Los salvajes: lo que ocupa la fila de un mapa, con un puntero por cada lista de `lists`. Los huecos de cada una, con su
   * probabilidad, van repartidos por métodos.
   */
  wild: {
    row: 20,
    lists: [
      [['grass', [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1]]],
      [['surf', [60, 30, 5, 4, 1]]],
      [['rock-smash', [60, 30, 5, 4, 1]]],
      [
        ['old-rod', [70, 30]],
        ['good-rod', [60, 20, 20]],
        ['super-rod', [40, 40, 15, 4, 1]],
      ],
    ],
  },
  /** Los brotes: la fila lleva la especie, el nivel y el número del mapa, que es del grupo 0. */
  outbreaks: { count: 5, row: 12, level: 10, map: 11, chance: 50 },
  /** Las rutas del errante: en cada fila, un mapa del grupo 0 y los de al lado. Una entera sin mapas (0xFF) es el final. */
  roamer: { row: 6, max: 32, level: 40, rate: 25, species: [380, 381] },
  /** Feebas: en qué mapa, y cómo se eligen sus casillas entre las de agua. Las primeras no valen, porque no se llega a ellas. */
  feebas: { species: 349, map: 0x0022, min: 20, max: 25, chance: 50, spots: 6, first: 4, tiles: 447, water: 0x15 },
  /** El dibujo de un mapa: sus medidas, sus casillas y las dos listas de lo que hace cada una; la segunda, desde `second`. */
  layout: { width: 0, height: 4, blocks: 12, tilesets: [16, 20], behaviors: 16, second: 512, id: 0x3ff },
  /** Las salas con salvajes propios. En las dos, la lista de cada Pokémon lleva la especie y, detrás, su nivel. */
  facilities: {
    mon: 12,
    /** En el nivel libre se cuenta con el mejor del equipo, y como poco con este. */
    lowest: 60,
    /** Hay pisos y rondas; se cambia de ronda cada tantas victorias. En los huecos va el puesto en la lista, desde el 1. */
    pyramid: { map: 0x1a1a, floors: 7, rounds: 20, wins: 7, spread: 5 },
    /** Hay cuatro listas de tres Pokémon, según la racha. En los huecos va la especie. */
    pike: { map: 0x1a27, mons: 3, streaks: [280, 560, 840] },
  },
  /** Cada paleta de los iconos es un puntero y una etiqueta. */
  paletteRow: 8,
} as const;
