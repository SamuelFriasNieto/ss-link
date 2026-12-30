import type { EngineGame } from '@ss-link/core';

/** Los juegos del motor (ADR 0008 y 0062). La carátula es un JPEG porque WikiDex no la tiene en PNG. */
export const games: readonly EngineGame[] = [
  { id: 'emerald', name: 'Pokémon Esmeralda', prefixes: ['BPE'], coverUrl: 'https://images.wikidexcdn.net/mwuploads/wikidex/0/02/latest/20211108123052/Caratula_Esmeralda.jpg' },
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
} as const;

/** Las tablas de la ROM, iguales de forma en todas las versiones. */
export const cartridge = {
  /** Al principio de la ROM, el juego lleva una cabecera con punteros a sus datos, para otros programas. Dónde está cada uno. */
  tables: { icons: 0x138, iconPalettes: 0x13c, palettes: 0x140, moves: 0x148, abilities: 0x1c0, items: 0x1c8, moveData: 0x1cc },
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
  /** En la cabecera de un mapa, su sitio. */
  map: { section: 0x14 },
  /** Los sitios: cuántos hay y, en su fila, el puntero al nombre. */
  place: { count: 213, row: 8, name: 4 },
  /** Cada paleta de los iconos es un puntero y una etiqueta. */
  paletteRow: 8,
} as const;
