// Lo que lee el jugador, en español: de aquí sale la forma de los demás idiomas (ADR 0075).
import type { BossTexts } from '@ss-link/family-pokemon';

/** Los textos de los jefes (`story/bosses.ts`), por la clave que llevan en la tabla. */
export interface StoryTexts extends BossTexts {
  bosses: Record<BossKey, string>;
  badges: Record<'stone' | 'knuckle' | 'dynamo' | 'heat' | 'balance' | 'feather' | 'mind' | 'rain', string>;
  items: Record<'greatBall' | 'devonGoods' | 'itemfinder' | 'fly', string>;
  places: Record<'slateportMuseum' | 'lavaridgeGym' | 'petalburgGym', string>;
}
type BossKey =
  | 'rival-route-103'
  | 'aqua-petalburg-woods'
  | 'gym-roxanne'
  | 'aqua-rusturf-tunnel'
  | 'gym-brawly'
  | 'aqua-slateport-museum'
  | 'rival-route-110'
  | 'wally-mauville'
  | 'gym-wattson'
  | 'maxie-mt-chimney'
  | 'gym-flannery'
  | 'gym-norman'
  | 'shelly-weather-institute'
  | 'rival-route-119'
  | 'gym-winona'
  | 'rival-lilycove'
  | 'maxie-magma-hideout'
  | 'matt-aqua-hideout'
  | 'gym-tate-liza'
  | 'maxie-space-center'
  | 'archie-seafloor-cavern'
  | 'gym-juan'
  | 'wally-victory-road'
  | 'steven-meteor-falls';

export interface Texts {
  noMemory: string;
  noRom: string;
  cannotRead: string;
  notStarted: string;
  loading: string;
  noParty: string;
  noBattle: string;
  unknownBattle: string;
  readingWild: string;
  noWild: string;
  noInstantText: string;
  noExp: string;
  noDuo: string;
  noneAble: string;
  /** A quien se vence al final de la Liga. */
  champion: string;
  noWideView: string;
  readingItems: string;
  noItems: string;
  noVersus: string;
  battleBusy: string;
  unknownProgram: string;
  unreadableSavedGame: string;
  story: StoryTexts;
}

export const es: Texts = {
  noMemory: 'La memoria del juego no está disponible',
  noRom: 'No se puede leer la ROM',
  cannotRead: 'No se sabe leer esta versión del juego',
  notStarted: 'La partida aún no ha empezado (¿estás en la pantalla de título?)',
  loading: 'El juego está cargando',
  noParty: 'Todavía no hay equipo',
  noBattle: 'No hay combate',
  unknownBattle: 'Esta clase de combate no se sabe leer',
  readingWild: 'Leyendo los salvajes del mapa',
  noWild: 'No se pueden leer los salvajes de este mapa',
  noInstantText: 'Esta versión del juego no permite el texto instantáneo',
  noExp: 'Esta versión del juego no permite cambiar la experiencia',
  noDuo: 'Esta versión del juego no permite los combates en pareja',
  noneAble: 'No te queda ningún Pokémon que pueda luchar',
  champion: 'Plubio',
  noWideView: 'La Game Boy Advance no dibuja más ancho que su pantalla',
  readingItems: 'Leyendo los objetos del mapa',
  noItems: 'No se pueden leer los objetos de este mapa',
  noVersus: 'Esta versión del juego no permite combatir entre jugadores',
  battleBusy: 'No se puede combatir ahora',
  unknownProgram: 'No se reconoce el programa de esta versión: aquí no se ven los amigos en el mapa',
  unreadableSavedGame: 'No se puede leer la partida guardada',
  story: {
    bosses: {
      'rival-route-103': 'el rival en la Ruta 103',
      'aqua-petalburg-woods': 'el Equipo Aqua en el Bosque Petalia',
      'gym-roxanne': 'Petra',
      'aqua-rusturf-tunnel': 'el Equipo Aqua en el Túnel Fervergal',
      'gym-brawly': 'Marcial',
      'aqua-slateport-museum': 'el Equipo Aqua en el museo de Ciudad Portual',
      'rival-route-110': 'el rival en la Ruta 110',
      'wally-mauville': 'Blasco en Ciudad Malvalona',
      'gym-wattson': 'Erico',
      'maxie-mt-chimney': 'Magno en el Monte Cenizo',
      'gym-flannery': 'Candela',
      'gym-norman': 'Norman',
      'shelly-weather-institute': 'Silvina en el Instituto Meteorológico',
      'rival-route-119': 'el rival en la Ruta 119',
      'gym-winona': 'Alana',
      'rival-lilycove': 'el rival en Ciudad Calagua',
      'maxie-magma-hideout': 'Magno en la Guarida Magma',
      'matt-aqua-hideout': 'Tolo en la Guarida Aqua',
      'gym-tate-liza': 'Vito y Leti',
      'maxie-space-center': 'Magno en el Centro Espacial',
      'archie-seafloor-cavern': 'Aquiles en la Caverna Abisal',
      'gym-juan': 'Galano',
      'wally-victory-road': 'Blasco en la Calle Victoria',
      'steven-meteor-falls': 'Máximo en la Cascada Meteoro',
    },
    badges: {
      stone: 'Medalla Piedra',
      knuckle: 'Medalla Puño',
      dynamo: 'Medalla Dinamo',
      heat: 'Medalla Calor',
      balance: 'Medalla Equilibrio',
      feather: 'Medalla Pluma',
      mind: 'Medalla Mente',
      rain: 'Medalla Lluvia',
    },
    items: {
      greatBall: 'una Super Ball',
      devonGoods: 'las Piezas Devon',
      itemfinder: 'el Buscaobjetos',
      fly: 'la MO02 (Vuelo)',
    },
    places: {
      slateportMuseum: 'el museo de Ciudad Portual',
      lavaridgeGym: 'el gimnasio de Pueblo Lavacalda',
      petalburgGym: 'el gimnasio de Ciudad Petalia',
    },
    tm: (number) => `MT${number}`,
  },
};
