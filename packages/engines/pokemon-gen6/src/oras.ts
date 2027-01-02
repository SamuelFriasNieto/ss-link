// El programa de Rubí Omega y Zafiro Alfa: el de X e Y vuelto a compilar, con casi todo en el mismo sitio. Aquí va solo lo que
// cambia, sacado comparando las funciones de los dos y visto en los dos juegos (los europeos, revisión 2), que lo tienen todo en el mismo sitio.
import { archives as xyArchives, mapItems as xyItems, program as xy, saveFile as xySave } from './game';
import type { Archives, MapItemsData, Program, SaveFile } from './programs';

export const program: Program = {
  ...xy,
  world: 'hoenn',
  // La preparación del combate lleva 20 bytes más al final.
  battle: { ...xy.battle, context: 0x473c, event: { setup: 0x30, scene: 0x248, wilds: 0x270 } },
  player: { ...xy.player, at: 0x7cc },
  map: {
    ...xy.map,
    camera: 0x14,
    matrix: 0xb80,
    slots: 0x369c,
    slotCount: 0x36a0,
    /** Hay tres más delante de las de andar y correr sin moverse del sitio; con las de X e Y, los amigos se deslizaban. */
    actions: { ...xy.map.actions, walk: 29, run: 30 },
    /** El segundo de cada uno, con el traje de los concursos. */
    looks: { 172: 'boy', 174: 'boy', 171: 'girl', 173: 'girl' },
    /** Como aquí nadie se viste, a los amigos se les ve con los del jugador. */
    models: { boy: 172, girl: 171 },
    heaps: { root: 0x1400_0038, needs: { 0x159: 0x34000, 0x15a: 0x24000, 0x5d: 0x50000 } },
    // Mide 8 bytes más: lo que va por detrás de su sitio y su transformación está más lejos.
    character: { ...xy.map.character, size: 0xab0, action: 0x904, facing: 0x906, actionState: 0x908, drawing: 0x98c, worn: 0x9a0 },
  },
  // Aquí nadie se viste.
  dress: null,
  story: {
    ...xy.story,
    id: 'oras',
    blocks: {
      bag: { id: 1, at: 0x400, size: 0xb90, memory: 0x2d8 },
      misc: { id: 11, at: 0x4200, size: 0x130, memory: 0x3420 },
      trainer: { id: 17, at: 0x14000, size: 0x170, memory: 0x129a8 },
      events: { id: 19, at: 0x14a00, size: 0x504, memory: 0x13144 },
    },
    // Dos máquinas más.
    pockets: {
      ...xy.story.pockets,
      machines: { at: 0x7c0, slots: 108 },
      medicine: { at: 0x970, slots: 64 },
      berries: { at: 0xa70, slots: 72 },
    },
  },
  language: 0x129d5,
  repel: 0x16ad6,
  // La tirada está en `0x4E4778`; la probabilidad de cada terreno, que es la misma en todos los mapas, en `0xF308C` de `DllField.cro`.
  grace: { at: 0x184, size: 6, flags: 5, waits: 2 },
  // Sin la lista aparte de los que vienen de antes: todos son de esta generación.
  dex: { ...xy.dex, at: 0x1364c, foreign: null },
};

/** Como la de X e Y, con un bloque más grande (la Pokédex) y más al final. */
export const saveFile: SaveFile = { ...xySave, size: 0x76000, table: 0x75e10 };

export const archives: Archives = {
  ...xyArchives,
  personal: 'a/1/9/5',
  learnsets: 'a/1/9/1',
  // Todos en un solo archivo, con una lista delante de dónde empieza cada uno.
  moves: { archive: 'a/1/8/9', packed: true },
  descriptions: 16,
  evolutions: 'a/1/9/2',
  trainers: { data: 'a/0/3/6', teams: 'a/0/3/8', count: 950, wide: true },
  messages: { 1: 'a/0/7/1', 2: 'a/0/7/3', 3: 'a/0/7/4', 4: 'a/0/7/5', 5: 'a/0/7/6', 7: 'a/0/7/7', 8: 'a/0/7/8' },
  texts: { move: { file: 14, count: 622 }, ability: { file: 37, count: 192 }, item: { file: 114, count: 776 }, place: { file: 90, count: 356 } },
  maps: { ...xyArchives.maps, archive: 'a/0/1/3', table: 536, count: 536 },
  icons: { archive: 'a/0/9/1', egg: 973 },
};

/**
 * Los objetos del mapa. Cada oculto lleva el suyo en la ficha. Detrás de esa lista hay otra de 33, en los sitios Espejismo y en Isla
 * Creciente, que no se da: qué hay en cada uno se sortea y vuelve cada día (`0x4E48DC`).
 */
export const mapItems: MapItemsData = {
  ...xyItems,
  common: { ...xyItems.common, archive: 'a/0/2/9', ground: 39, hidden: null, stones: { file: 57, script: 10250 } },
  hidden: { ...xyItems.hidden, count: 171, fields: { ...xyItems.hidden.fields, item: 0 } },
  megaStoneModel: 0x203d,
  // Las que se borran cada día las recorre `0x406BA8`.
  flags: { ...xyItems.flags, daily: { from: 3040, to: 3120 } },
};
