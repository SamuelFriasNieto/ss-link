// Las versiones de Esmeralda como datos (ADR 0008). Para añadir una: un JSON en versions/ y una línea aquí.
import { games } from './game';
import { hex } from './num';
import emeraldEn from '../versions/emerald-en.json';
import emeraldEs from '../versions/emerald-es.json';

/** Todas son de la RAM, y casi no cambian de un idioma a otro (#481). */
export const ADDRESSES = [
  /** El equipo, y aparte cuántos hay. */
  'party',
  'partyCount',
  /** Los punteros a los dos bloques de la partida en marcha: el primero lleva el mapa, y el segundo, la Pokédex. Cambian de sitio. */
  'saveBlock1',
  'saveBlock2',
  /** La cabecera del mapa cargado: a cero hasta que se entra en la partida. */
  'mapHeader',
  /** Las rutinas que lleva el juego en cada momento. */
  'main',
  /** El equipo rival, o los dos: con dos entrenadores, el del segundo empieza en el cuarto hueco. */
  'enemyParty',
  /** Qué clase de combate es, a bits. */
  'battleFlags',
  /** De cada combatiente, su hueco en el equipo y su puesto en el campo. */
  'battlerSlots',
  'battlerPositions',
  /** Los datos con los que se calcula el combate, de cada combatiente. */
  'battlers',
  /** El número de los dos entrenadores rivales. */
  'opponents',
  /** Los personajes del mapa, y lo que lleva el juego del protagonista. */
  'objects',
  'avatar',
  /** Todo lo que se dibuja suelto, y lo que se le suma por el movimiento de la cámara. */
  'sprites',
  'spriteOffset',
  /** Si un guion o un menú tienen parado al jugador, y el fundido de la pantalla. */
  'controlsLocked',
  'fade',
  /** Los colores, antes de fundidos y del tiempo que hace. */
  'palettes',
  /** Lo que se le pasa a un efecto del mapa. */
  'effectArguments',
  /** El mapa donde está el errante. No va en la partida: al abrirla no está en ninguno hasta que se cambia de mapa. */
  'roamerMap',
  /** Con un 1, al andar no sale ningún salvaje. El juego lo mira siempre, pero no lo pone nunca. */
  'wildDisabled',
  /** El intérprete del guion en marcha. */
  'scriptContext',
] as const;
export type Address = (typeof ADDRESSES)[number];

/** Las tablas de la ROM que no están en su cabecera de los datos (`cartridge`, en `game.ts`). */
export const TABLES = [
  /** Los entrenadores. */
  'trainers',
  /** La experiencia de cada nivel, por curvas. */
  'experience',
  /** Lo que aprende cada especie por nivel. */
  'learnsets',
  /** En qué evoluciona cada especie. */
  'evolutions',
  /** Lo que cuenta el juego de cada movimiento, desde el 1. */
  'moveInfo',
  /** Las cabeceras de los mapas, por grupos. */
  'maps',
  /** Los sitios del mapa de la región. */
  'places',
  /** Cómo es cada personaje del mapa: un puntero por dibujo. */
  'graphics',
  /** Los colores de los personajes, con su etiqueta. */
  'objectPalettes',
  /** El guion que planta los árboles de bayas al empezar. Lo nombra otro guion, no el código. */
  'newTrees',
  /** Los salvajes de cada mapa. */
  'wild',
  /** Los brotes masivos que puede haber. */
  'outbreaks',
  /** Las rutas por las que se mueve el errante. */
  'roamerRoutes',
  /** De la Pirámide Batalla: qué hueco sale en cada piso y, según el nivel del reto, qué Pokémon es ese hueco en cada ronda. */
  'pyramidWild',
  'pyramidOpen',
  'pyramid50',
  /** De la sala de los salvajes del Pike Batalla: con qué probabilidad sale cada uno y a qué nivel. */
  'pikeWild',
  'pikeMons',
  /** Los textos del combate: un puntero por número. */
  'battleStrings',
  /** Los textos que se están escribiendo. Esta es de la RAM. */
  'textPrinters',
] as const;
export type Table = (typeof TABLES)[number];

/** Las funciones del juego que cambian o llaman los amigos en el mapa (`overworld/code.ts`, donde está la huella de cada una). */
export const MAP_FUNCTIONS = [
  'fieldRoutine',
  'fieldScreen',
  'fieldStep',
  'saveObjects',
  'collides',
  'freeObject',
  'objectAt',
  'spawn',
  'remove',
  'tintPalette',
  'surfMount',
  'updateSurfMount',
  'destroySprite',
] as const;
export type MapFunction = (typeof MAP_FUNCTIONS)[number];

/** Las del combate en pareja (`duo-battle/program.ts`, donde está la huella de cada una). */
export const DUO_FUNCTIONS = [
  'initBattle',
  'initBattleNow',
  'startMulti',
  'startBattle',
  'createBattleTask',
  'battleTask',
  'finishBattle',
  'battleWon',
  'freeBattle',
  'trainerMoney',
  'checkTeams',
  'chooseActions',
  'specialBattle',
  'specialTask',
  'standbyText',
  'putBuffer',
  'initControllers',
  'partyOrder',
  'noneToSwitch',
  'asPlayer',
  'asOpponent',
  'asPartner',
  'partnerDone',
  'partnerRun',
  'opponentDone',
  'opponentRun',
  'drawOpponent',
  'beginIntro',
  'playerNumber',
  'environment',
  'mapScene',
  'lockControls',
  'freezeObjects',
  'stopAvatar',
  'endWild',
  'setScreen',
  'runScript',
  'scriptBattler',
  'battleString',
  'markSeen',
  'createMon',
  'monStats',
  /** Lo que dice cada entrenador al perder. */
  'loseTextA',
  'loseTextB',
  'playerRun',
  'playerDone',
  'throwBall',
  'markCaught',
  'runAway',
  'itemUse',
  'storageFull',
  'addItem',
  'playSong',
  'launchAnim',
  'runTurn',
  'faintedActions',
  /** Las del combate por cable: quién lleva al rival, y las que le hablan al cable. */
  'asRival',
  'rivalDone',
  'rivalRun',
  'markBattler',
  'introSlide',
  'drawScene',
] as const;

/** Todas las que se cambian o a las que se llama. Quien las usa mira antes que sean ellas. */
export const FUNCTIONS = [
  ...MAP_FUNCTIONS,
  /** La que pinta cada letra de un texto. */
  'renderFont',
  /** La que enseña lo pintado en una ventana. */
  'copyWindow',
  /** La que cura el equipo en un Centro Pokémon. */
  'healParty',
  /** La que reparte la experiencia en un combate, y la que da un dato de un Pokémon del equipo. */
  'getExp',
  'getMonData',
  ...DUO_FUNCTIONS,
] as const;
export type GameFunction = (typeof FUNCTIONS)[number];

export interface GameVersion extends Record<Address, number> {
  id: string;
  label: string;
  sha1: string;
  gameId: string;
  gameCode: string;
  language: string;
  /** Un sitio de la ROM donde el código del juego nombra cada dirección: si ahí hay otra, es otro programa. */
  usedAt: Record<Address, number>;
  /** El sitio de la ROM donde el código nombra cada tabla. No se compara: la dirección se lee de ahí. */
  namedAt: Record<Table, number>;
  /** Dónde empieza cada función: su dirección en la memoria, no el sitio en el archivo. */
  functions: Record<GameFunction, number>;
}

type VersionJson = Omit<GameVersion, Address | 'usedAt' | 'namedAt' | 'functions'> &
  Record<Address, string> & { usedAt: Record<Address, string>; namedAt: Record<Table, string>; functions: Record<GameFunction, string> };

const parse = <K extends string>(keys: readonly K[], raw: Record<K, string>, where: string) =>
  Object.fromEntries(keys.map((k) => [k, hex(raw[k], `${where}.${k}`)])) as Record<K, number>;

/** Convierte los JSON en datos validados. Lanza si alguno está mal o sin rellenar. */
export function parseVersions(raw: VersionJson[]): GameVersion[] {
  return raw.map((v) => {
    if (!games.find((g) => g.id === v.gameId)?.prefixes.some((p) => v.gameCode.startsWith(p)))
      throw new Error(`Datos del juego: ${v.id}.gameId no es el de su código`);
    return {
      ...v,
      ...parse(ADDRESSES, v, v.id),
      usedAt: parse(ADDRESSES, v.usedAt, `${v.id}.usedAt`),
      namedAt: parse(TABLES, v.namedAt, `${v.id}.namedAt`),
      functions: parse(FUNCTIONS, v.functions, `${v.id}.functions`),
      sha1: v.sha1.toLowerCase(),
    };
  });
}

export const loadVersions = (): GameVersion[] => parseVersions([emeraldEs, emeraldEn]);
