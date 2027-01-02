import type { EngineGame } from '@ss-link/core';
import { RAM } from '@ss-link/system-nds';
import bw from './games/bw/game.json';
import { hex } from './num';

const covers = 'https://images.wikidexcdn.net/mwuploads/wikidex/';
/** Los juegos del motor. Los dos son el mismo programa (ADR 0008). */
export const games: readonly EngineGame[] = [
  { id: 'black', name: 'Pokémon Negro', prefixes: ['IRB'], coverUrl: covers + '9/94/latest/20260102105725/Pokémon_Edición_Negra.png' },
  { id: 'white', name: 'Pokémon Blanco', prefixes: ['IRA'], coverUrl: covers + '9/99/latest/20260102105819/Pokémon_Edición_Blanca.png' },
];

const pocket = (p: { at: string; slots: number }) => ({ at: hex(p.at, 'story.bag'), slots: p.slots });

/** Los datos del programa de Blanco y Negro. */
export const program = {
  world: bw.world,
  /** Cuántos mapas tiene (`a/0/1/2`). */
  maps: bw.maps,
  save: {
    /** El puntero a la copia de la partida, en lo que señala `savePointer`. */
    block: hex(bw.save.block, 'save.block'),
    /** Dentro de la copia, que tiene la forma del archivo. */
    party: hex(bw.save.party, 'save.party'),
    pokedex: hex(bw.save.pokedex, 'save.pokedex'),
    /** Las marcas de lo que ya ha pasado, un bit por marca. */
    flags: hex(bw.save.flags, 'save.flags'),
    /** El enjambre que ha tocado hoy: su puesto en `outbreaks` de la versión. */
    outbreak: hex(bw.save.outbreak, 'save.outbreak'),
    /** Los pasos que le quedan al Repelente. */
    repel: hex(bw.save.repel, 'save.repel'),
    money: hex(bw.save.money, 'save.money'),
    /** Lo que ocupa sin el pie, que es solo del cartucho. */
    size: hex(bw.cartridge.footer.at, 'cartridge.footer.at'),
  },
  /** Las dos copias de la partida en el cartucho: el pie de cada una y los bloques que se leen, con su puesto en la tabla de sumas. */
  cartridge: {
    copies: [0, hex(bw.cartridge.second, 'cartridge.second')],
    copySize: hex(bw.cartridge.copySize, 'cartridge.copySize'),
    footer: {
      at: hex(bw.cartridge.footer.at, 'cartridge.footer.at'),
      sums: hex(bw.cartridge.footer.sums, 'cartridge.footer.sums'),
      count: hex(bw.cartridge.footer.count, 'cartridge.footer.count'),
      length: hex(bw.cartridge.footer.length, 'cartridge.footer.length'),
      crc: hex(bw.cartridge.footer.crc, 'cartridge.footer.crc'),
    },
    blocks: bw.cartridge.blocks.map((b) => ({ index: b.index, at: hex(b.at, 'cartridge.blocks'), size: hex(b.size, 'cartridge.blocks') })),
  },
  /** La historia: dónde está cada dato dentro de la partida. */
  story: {
    /** Cuál es, para la red: las dos ediciones, la misma. */
    id: bw.story.id,
    /** Qué número lleva la partida de cada edición. */
    editions: bw.story.editions as Readonly<Record<number, string | undefined>>,
    /** La marca de vencido de un entrenador es esta más su número. */
    trainerFlag: bw.story.trainerFlag,
    badges: hex(bw.story.badges, 'story.badges'),
    profile: {
      name: hex(bw.story.profile.name, 'story.profile.name'),
      nameChars: bw.story.profile.nameChars,
      trainerId: hex(bw.story.profile.trainerId, 'story.profile.trainerId'),
      edition: hex(bw.story.profile.edition, 'story.profile.edition'),
      /** 1, chica. */
      gender: hex(bw.story.profile.gender, 'story.profile.gender'),
    },
    /** De la tarjeta de entrenador: la fecha de cada medalla, cuándo fue la última y cuánto brilla cada una. */
    card: {
      at: hex(bw.story.card.at, 'story.card.at'),
      size: bw.story.card.size,
      dates: hex(bw.story.card.dates, 'story.card.dates'),
      last: hex(bw.story.card.last, 'story.card.last'),
      shine: hex(bw.story.card.shine, 'story.card.shine'),
      newShine: bw.story.card.newShine,
    },
    /** Las variables llegan hasta las marcas (`save.flags`). */
    vars: { at: hex(bw.story.vars.at, 'story.vars.at'), first: bw.story.vars.first },
    /** Los bolsillos. Cada hueco: el objeto y cuántos hay. */
    bag: {
      at: hex(bw.story.bag.items.at, 'story.bag.items'),
      items: pocket(bw.story.bag.items),
      key: pocket(bw.story.bag.key),
      machines: pocket(bw.story.bag.machines),
      medicine: pocket(bw.story.bag.medicine),
      berries: pocket(bw.story.bag.berries),
    },
  },
  /** La posición en vivo, en lo que señala `gamePointer`. */
  location: hex(bw.location, 'location'),
  /** El puntero al mapa en marcha (`fieldmap.c`), en lo que señala `gamePointer`. Nulo si no lo hay. */
  field: hex(bw.field, 'field'),
  /** Allí mismo, el puntero a la pantalla en marcha: el mapa, un combate… */
  screen: hex(bw.screen, 'screen'),
  /** El puntero a la cámara, en el mapa en marcha. */
  fieldCamera: hex(bw.fieldCamera, 'fieldCamera'),
  /** En lo que señala `gamePointer`, el puntero a los datos de la partida en marcha; en ellos, la estación (0, primavera). */
  data: hex(bw.data, 'data'),
  season: hex(bw.season, 'season'),
  /** También en ellos: la tabla de salvajes del mapa, como en la ROM. */
  wildTable: hex(bw.wildTable, 'wildTable'),
  /** El trozo de código que lleva el combate. */
  battleOverlay: bw.battleOverlay,
  /** El que lleva los eventos del mapa, y entre ellos el que empieza un combate. */
  eventOverlay: bw.eventOverlay,
  /** Otro del mapa: el de los intercambios con un personaje. */
  tradeOverlay: bw.tradeOverlay,
  /** El mapa en marcha. En lo que señala `gamePointer`: el evento (0, el jugador está libre) y el mapa. */
  map: {
    event: hex(bw.map.event, 'map.event'),
    running: hex(bw.field, 'field'),
    /** En los datos de la partida en marcha: el gestor de personajes. */
    manager: hex(bw.map.manager, 'map.manager'),
    /** En el mapa en marcha: los efectos, la cámara y si se anda por casillas (0), por raíles o de las dos formas. */
    effects: hex(bw.map.effects, 'map.effects'),
    camera: hex(bw.fieldCamera, 'fieldCamera'),
    kind: hex(bw.map.kind, 'map.kind'),
    /** Dónde apunta el sistema de la consola el principio y el final de la memoria que el juego no usa. */
    freeFrom: hex(bw.map.freeFrom, 'map.freeFrom'),
    freeTo: hex(bw.map.freeTo, 'map.freeTo'),
    ram: RAM,
    /** Los dibujos de los dos protagonistas. */
    sprites: bw.map.sprites,
  },
  /** Los enjambres: la marca desde la que los hay, sus niveles y cuánto salen. Dónde y cuáles, en cada versión. */
  outbreaks: bw.outbreaks,
  /** Los paquetes de la ROM. */
  archives: bw.archives,
  /** Los archivos de guiones de los objetos del suelo y de los ocultos, los guiones comunes que dan uno, el que además lo apunta con la marca que recibe (`giveOnce`) y cuántas marcas hay. */
  items: bw.items,
  /** El archivo de los guiones comunes de los entrenadores, en `scripts`. */
  trainerScripts: bw.trainerScripts,
  /** Cada lista de textos: su archivo en `messages` y cuántos lleva. */
  texts: bw.texts,
  icons: {
    /** La paleta (0 a 2) de cada icono: las especies, los dos huevos y las formas. Es una tabla del código del juego. */
    palettes: bw.icons.palettes,
    /** La de la hembra, donde es otra. */
    female: bw.icons.female as Readonly<Record<number, number | undefined>>,
  },
};
