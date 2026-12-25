import { program } from './game';

// Ayudas de las herramientas de `tools/` (ADR 0003), con los mismos nombres que en los demás motores. Lo que falta se
// declara aquí con su motivo, y la herramienta que lo usa lo dice en vez de fallar. Al hacer cada capacidad, se cambia su
// motivo por la ayuda.
const absent = (what: string) => ({ ausente: `todavía no están hechos ${what} de Blanco y Negro` });

const battles = absent('los combates');
const map = absent('los cambios en el mapa');
const story = absent('la historia ni los guardados');
const team = absent('los iconos ni los cambios de equipo');

export const allowTestTeam = battles;
export const arriveAt = battles;
export const battleTeam = battles;
export const commandProgram = battles;
export const monField = battles;
export const sharingTeam = battles;
export const testCommands = battles;

export const createOverworld = map;
export const freeProbe = map;
export const installInteraction = map;
export const mapChecks = map;
export const mapProgram = map;
export const setRepel = map;
export const travel = map;
export const watchField = map;

export const bossesNamed = story;
export const compareSaves = story;
export const halfIsValid = story;
export const lastHalf = story;
export const lastSaved = story;
export const openBag = story;
export const POCKET = story;
export const sceneChecks = story;
export const storyProgram = story;

export const setTeam = team;

/** Pueblo Arcilla, la Ruta 1, un interior, la Ciudad Negra, el Bosque Blanco y una sala de conexión, que no tiene sitio. */
export const mapSamples = () => ({ maps: program.maps, samples: [389, 317, 390, 0, 424, 150] });

/** Los papeles de cada prueba: entrenadores, casillas, escenas y mapas de muestra. */
export const testData = absent('los datos de prueba');
/** Los números del programa que escriben o buscan las demás. */
export const dataForMatch = testData;
export const isComplete = testData;
