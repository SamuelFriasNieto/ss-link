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
  },
  /** La posición en vivo, en lo que señala `gamePointer`. */
  location: hex(bw.location, 'location'),
  /** El puntero al mapa en marcha (`fieldmap.c`), en lo que señala `gamePointer`. Nulo si no lo hay. */
  field: hex(bw.field, 'field'),
  /** El puntero a la cámara, en el mapa en marcha. */
  fieldCamera: hex(bw.fieldCamera, 'fieldCamera'),
  /** En lo que señala `gamePointer`, el puntero a los datos de la partida en marcha; en ellos, la estación (0, primavera). */
  data: hex(bw.data, 'data'),
  season: hex(bw.season, 'season'),
  /** También en ellos: la tabla de salvajes del mapa, como en la ROM. */
  wildTable: hex(bw.wildTable, 'wildTable'),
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
    /** Los botones que se están pulsando. No está en nada: su sitio es fijo. */
    held: hex(bw.map.held, 'map.held'),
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
  /** Los archivos de guiones de los objetos del suelo y de los ocultos, los guiones comunes que dan uno y cuántas marcas hay. */
  items: bw.items,
  /** Cada lista de textos: su archivo en `messages` y cuántos lleva. */
  texts: bw.texts,
  icons: {
    /** La paleta (0 a 2) de cada icono: las especies, los dos huevos y las formas. Es una tabla del código del juego. */
    palettes: bw.icons.palettes,
    /** La de la hembra, donde es otra. */
    female: bw.icons.female as Readonly<Record<number, number | undefined>>,
  },
};
