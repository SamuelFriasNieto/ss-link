// Lo que lee el jugador, en español: de aquí sale la forma de los demás idiomas (ADR 0075).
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
  noWideView: string;
  readingItems: string;
  noItems: string;
  notYet: string;
  unknownProgram: string;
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
  noWideView: 'La Game Boy Advance no dibuja más ancho que su pantalla',
  readingItems: 'Leyendo los objetos del mapa',
  noItems: 'No se pueden leer los objetos de este mapa',
  notYet: 'Todavía no se puede en Pokémon Esmeralda',
  unknownProgram: 'No se reconoce el programa de esta versión: aquí no se ven los amigos en el mapa',
};
