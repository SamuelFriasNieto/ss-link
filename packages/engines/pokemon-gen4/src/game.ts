import type { EngineMatch } from '@ss-link/core';
import raw from './games/hgss/game.json';
import soulSilver from './games/hgss/soul-silver.json';
import dp from './games/dp/game.json';
import pearl from './games/dp/pearl.json';
import pt from './games/pt/game.json';

const covers = 'https://images.wikidexcdn.net/mwuploads/wikidex/';
export const games = [
  {
    id: 'soul-silver',
    name: 'Pokémon SoulSilver',
    prefixes: ['IPG'],
    coverUrl: covers + 'd/d0/latest/20241023140611/Pokémon_Edición_Plata_SoulSilver_carátula_ES.png',
  },
  {
    id: 'heart-gold',
    name: 'Pokémon HeartGold',
    prefixes: ['IPK'],
    coverUrl: covers + '1/17/latest/20241023140413/Pokémon_Edición_Oro_HeartGold_carátula_ES.png',
  },
  // Reducida: la original pasa del tamaño que admite la app.
  {
    id: 'platinum',
    name: 'Pokémon Platino',
    prefixes: ['CPU'],
    coverUrl: covers + 'thumb/f/f4/latest/20211108120853/Carátula_Pokémon_Platino_(ESP).png/800px-Carátula_Pokémon_Platino_(ESP).png',
  },
  { id: 'diamond', name: 'Pokémon Diamante', prefixes: ['ADA'], coverUrl: covers + '9/94/latest/20211108123315/Pokémon_Diamante.png' },
  { id: 'pearl', name: 'Pokémon Perla', prefixes: ['APA'], coverUrl: covers + '6/64/latest/20211108123252/Pokémon_Perla.png' },
];

// El esquema es independiente de los valores del fichero.
const structures = {
  battleLayout: 'type context battlers player opponent ally others trainers',
  battleContext: 'selected',
  battlerData: 'barSlot',
  setup: 'scene type parties result trainerIds trainers profiles levelUps',
  /** Los números de unos datos de un Pokémon (`MON_DATA_*`): del 116 en adelante no son los mismos en todos los programas. */
  monData: 'hp metLocation ball metTerrain',
  battleCtx: 'attacker target actions hp battleMon',
  /** `goesOn` y `caught`: los pasos con los que acaba la tarea que captura, sin acabar el combate y con el Pokémon capturado. */
  getter: 'ctx ballData captureType state ballId counter goesOn caught',
  ram: 'from to',
  common: 'from to',
  footer: 'size count length crc',
  repel: 'part offset',
  saveLayout: 'party location',
  field: 'size taskman location camera matrix objects running events save',
  camera: 'size fovySin fovyCos aspect near position target up',
  followMon: 'object species gender active shiny form',
  location: 'size map x z',
  manager: 'size count objects',
  object: 'size flags id map sprite facing param x z position order step task',
  task: 'size data',
  flag: 'active stepping ordered orderDone paused hidden noCollision',
  profile: 'at name nameChars id version size money language',
  varsFlags: 'at vars varBase flags',
  itemPocket: 'at slots',
  keyPocket: 'at slots',
  keyItems: 'from to',
  tmPocket: 'at slots',
  bag: 'at size balls',
  /**
   * El intercambio del juego (`Task_WirelessTrade`, ADR 0082): dónde va cada cosa en sus datos, y sus pasos: el de la
   * escena, el que abre su pantalla de elegir (`after`) y el que suelta lo suyo (`finish`). `gender`: el del perfil.
   * `overlay`: el trozo con la función de guardar. `lastItem`: el último objeto que existe en ese juego.
   */
  trade: 'size args agreed slot profile mine received scene after finish gender overlay lastItem',
  textFiles: 'move moveInfo ability item place',
};

const numbers =
  'maps outdoorsMatrix maxObjects playerId followMonId trainerFlagBase ballSlots battleOverlay bagOverlay fieldOverlay trainerMon setupSize setupBag setupStorage battleResult battleServer eventsEncounters freeFrom freeTo scriptContexts blockHeader cartridgeSize'.split(
    ' ',
  );
/** Los paquetes de la ROM que cambian de sitio de un programa a otro, por su ruta. */
const archives = ['messages', 'icons', 'personal', 'growth', 'evolutions', 'trainers', 'teams', 'encounters', 'moves', 'learnsets'] as const;
const lists = ['halves', 'saving', 'saves', 'badges', 'commands'];

function natural(value: unknown, key: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) throw Error('Dato de juego inválido en ' + key);
}

/**
 * Lo que cambia los salvajes de un mapa y no está en su tabla (Sinnoh): los encuentros especiales de la partida
 * (`SpecialEncounter`), la Pokédex Nacional, y qué mapas y listas de la ROM usa cada cosa.
 */
export interface WildSpecial {
  /** El índice de las partes de la partida (`SavePageInfo`), y dónde empiezan los datos (`body`). */
  pages: { at: number; size: number; location: number; data: number };
  encounters: { part: number; marsh: number; swarm: number; garden: number; swarmEnabled: number };
  national: { part: number; at: number };
  /** El paquete de la ROM con las listas de los Pokémon del día, y el número de cada una. */
  archive: string;
  lists: { garden: number; marshNational: number; marshLocal: number };
  /** El mapa de cada enjambre, en su orden. */
  swarmMaps: number[];
  gardenMap: number;
  /** Las zonas del Gran Pantano, en su orden. */
  marshMaps: number[];
}
const wildSpecial = {
  pages: 'at size location data',
  encounters: 'part marsh swarm garden swarmEnabled',
  national: 'part at',
  lists: 'garden marshNational marshLocal',
};

/** De dónde salen los objetos de cada mapa (ADR 0067). Los números de orden de los guiones cambian de un programa a otro. */
export interface MapItemsData {
  /** Los paquetes de la ROM con los eventos y los guiones de los mapas. */
  events: string;
  scripts: string;
  /** Dónde lleva la cabecera de un mapa el número de su archivo de guiones. */
  scriptsColumn: number;
  /** El archivo de guiones con lo que hay en cada Poké Ball del suelo. */
  groundScripts: number;
  /** La marca del primer oculto. */
  hiddenFlags: number;
  /** Las órdenes que ponen una variable y que miran si cabe un objeto. */
  setVar: number;
  hasSpace: number;
  /** Los guiones comunes que dan un objeto. */
  give: number[];
}

/** Todos los datos de un programa: con ellos el motor lo ofrece todo. */
export type Game = Omit<typeof raw, 'hiddenMaps' | 'mapItems' | 'setup' | 'setupLink' | 'footer' | 'repel'> & {
  hiddenMaps: number[];
  /** El pie de cada mitad del cartucho. `partCount`: el segundo contador, el de la parte, que solo lleva Platino. */
  footer: typeof raw.footer & { partCount?: number };
  /**
   * Los pasos que le quedan al Repelente: en qué parte de la partida y dónde en ella. `at`: dónde empieza esa parte en el
   * bloque, si es siempre el mismo sitio; sin él, lo dice el índice de `wildSpecial.pages`.
   */
  repel: { part: number; offset: number; at?: number };
  /** La marca de que alguien camina contigo (`FLAG_HAS_PARTNER` de Platino): con ella, los combates son los del juego. */
  partnerFlag?: number;
  /** El Pokérreloj, solo de Platino: dónde apunta a él un combate (`FieldBattleDTO.poketch`) y dónde está en la partida. */
  poketch?: { setup: number; save: number };
  mapItems: MapItemsData;
  /** El Pokéradar, de los juegos de Sinnoh: en el mapa en marcha, dónde señala su cadena (`RadarChain`), y en ella, si está en marcha. */
  radar?: { chain: number; active: number };
  /** Lo que tienen otros juegos de la generación y este no: objetos, y especies de las que solo conoce la forma normal. */
  tradeMissing?: { items: number[]; forms: number[] };
  /** El bolsillo de las Balls, si algún jefe de su historia da una. */
  ballPocket?: { at: number; slots: number };
  wildSpecial?: WildSpecial;
  /** Mapas con una tabla de salvajes de relleno: la entrada de la Zona Safari de HG/SS (todo Rattata, Magikarp y Goldeen). */
  fillerMaps?: number[];
  /** Otros dibujos con los que el protagonista va a pie, en algún mapa que lo pinta de otra manera. */
  playerSprites?: { boy: number[]; girl: number[] };
  /** El Subsuelo: el juego dibuja ese mapa en la pantalla de abajo, y sin lo que hace falta para el Pokémon de Surf. */
  undergroundMaps?: number[];
  setup: Omit<typeof raw.setup, 'outOfBall'> & { outOfBall?: number };
  /** En el combate, dónde va cada jugador, de qué lado está este y cuántos son. Diamante no lo tiene: se lo pregunta a la conexión. */
  setupLink?: typeof raw.setupLink;
};
type Base = Pick<Game, 'world' | 'hiddenMaps' | 'wildTable' | 'storyId' | 'rules' | 'saveLayout'>;
/** Lo que se sabe de un programa: lo básico siempre, y lo demás solo si ya se ha averiguado (ADR 0008). */
export type Program = Base & Partial<Omit<Game, keyof Base>>;

/** Dónde está la memoria que el juego deja libre: lo que hace falta para meterle código propio. */
const freeKeys = ['freeFrom', 'freeTo', 'ram'] as const;
export type FreeProgram = Program & Pick<Game, (typeof freeKeys)[number]>;
export const hasFree = (program: Program): program is FreeProgram => freeKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para leer el mapa en marcha, sin tocarlo: con eso se sabe qué salvajes salen (ADR 0060). */
const fieldKeys = ['field', 'object'] as const;
export type FieldProgram = Program & Pick<Game, (typeof fieldKeys)[number]>;
export const hasField = (program: Program): program is FieldProgram => fieldKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para poner personajes en el mapa (ADR 0028). `followMon` solo lo tienen los juegos en los que te sigue un Pokémon. */
const mapKeys = [
  'field',
  'camera',
  'location',
  'manager',
  'object',
  'task',
  'outdoorsMatrix',
  'maxObjects',
  'playerId',
  'flag',
  'fieldOverlay',
  'commands',
  'common',
  'saving',
  'saves',
  'scriptContexts',
  'freeFrom',
  'freeTo',
  'ram',
] as const;
export type MapProgram = Program & Pick<Game, (typeof mapKeys)[number]>;
export const hasMap = (program: Program): program is MapProgram => mapKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para leer y escribir la historia en la partida (ADR 0030), también la que hay guardada en el cartucho. */
const storyKeys = [
  'profile',
  'badges',
  'varsFlags',
  'itemPocket',
  'keyPocket',
  'keyItems',
  'tmPocket',
  'version',
  'trainerFlagBase',
  'halves',
  'cartridgeSize',
  'footer',
  'blockHeader',
] as const;
export type StoryProgram = Program & Pick<Game, (typeof storyKeys)[number]>;
export const hasStory = (program: Program): program is StoryProgram => storyKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para repartir la experiencia (ADR 0044) y ponerle un tope (ADR 0056) en los combates a solas. */
const expKeys = ['battleOverlay', 'archives', 'badges', 'profile', 'freeFrom', 'freeTo', 'ram'] as const;
export type ExpProgram = Program & Pick<Game, (typeof expKeys)[number]>;
export const hasExp = (program: Program): program is ExpProgram => expKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para los combates en pareja contra entrenadores (ADR 0038). */
const duoKeys = [
  'setup',
  'setupSize',
  'monData',
  'trainerMon',
  'battleCtx',
  'getter',
  'battleLayout',
  'battleResult',
  'battleServer',
  'varsFlags',
  'eventsEncounters',
] as const;
export type DuoProgram = MapProgram & ExpProgram & Pick<Game, (typeof duoKeys)[number]>;
export const hasDuo = (program: Program): program is DuoProgram => hasMap(program) && hasExp(program) && duoKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para cambiar Pokémon con otro jugador (ADR 0082). */
const tradeKeys = ['trade', 'profile'] as const;
export type TradeProgram = MapProgram & Pick<Game, (typeof tradeKeys)[number]>;
export const hasTrade = (program: Program): program is TradeProgram => hasMap(program) && tradeKeys.every((key) => program[key] !== undefined);

/** Lo que hace falta para el repelente constante (ADR 0065). */
export type RepelProgram = FieldProgram & Pick<Game, 'eventsEncounters' | 'repel'>;
export const hasRepel = (program: Program): program is RepelProgram =>
  hasField(program) && program.eventsEncounters !== undefined && program.repel !== undefined && (program.repel.at ?? program.wildSpecial) !== undefined;

/** Lo que hacen falta además los salvajes en pareja (ADR 0050). */
const wildDuoKeys = ['bagOverlay', 'setupBag', 'setupStorage', 'repel', 'bag', 'ballSlots'] as const;
export type WildDuoProgram = DuoProgram & Pick<Game, (typeof wildDuoKeys)[number]>;
export const hasWildDuo = (program: DuoProgram): program is WildDuoProgram => wildDuoKeys.every((key) => program[key] !== undefined);

/** Los datos que trae se comprueban siempre, y los básicos no pueden faltar. */
export function parseGame(value: unknown): Program {
  const data = value as Program;
  if (
    !data ||
    !['johto', 'sinnoh'].includes(data.wildTable) ||
    typeof data.rules !== 'string' ||
    !data.rules ||
    !data.world ||
    !data.storyId ||
    typeof data.world !== 'string' ||
    typeof data.storyId !== 'string' ||
    !Array.isArray(data.hiddenMaps)
  )
    throw Error('Datos de juego inválidos');
  data.hiddenMaps.forEach((map) => natural(map, 'hiddenMaps'));
  const fields = data as unknown as Record<string, Record<string, unknown> | undefined>;
  for (const [section, keys] of Object.entries(structures)) {
    if (fields[section] === undefined && section !== 'saveLayout') continue;
    for (const key of keys.split(' ')) natural(fields[section]?.[key], section + '.' + key);
  }
  if (data.followMon) natural(data.field?.followMon, 'field.followMon');
  for (const key of numbers) if (fields[key] !== undefined) natural(fields[key], key);
  if (data.archives !== undefined) {
    for (const key of archives) if (typeof data.archives[key] !== 'string' || !data.archives[key]) throw Error('Ruta de la ROM inválida: ' + key);
  }
  if (data.version !== undefined) {
    const editions = Object.values(data.version);
    if (!editions.length || new Set(editions).size !== editions.length) throw Error('Versiones de perfil inválidas');
    editions.forEach((n) => natural(n, 'version'));
  }
  if (data.footer?.partCount !== undefined) natural(data.footer.partCount, 'footer.partCount');
  if (data.partnerFlag !== undefined) natural(data.partnerFlag, 'partnerFlag');
  if (data.setupLink !== undefined) {
    for (const key of ['positions', 'side', 'mode'] as const) {
      natural(data.setupLink[key], 'setupLink.' + key);
      if (data.setupSize === undefined || data.setupLink[key] >= data.setupSize) throw Error('setupLink fuera del combate');
    }
  }
  if (data.poketch !== undefined) for (const key of ['setup', 'save'] as const) natural(data.poketch[key], 'poketch.' + key);
  if (data.mapItems !== undefined) {
    const { events, scripts, give } = data.mapItems;
    for (const path of [events, scripts]) if (typeof path !== 'string' || !path) throw Error('Ruta de la ROM inválida: mapItems');
    for (const key of ['scriptsColumn', 'groundScripts', 'hiddenFlags', 'setVar', 'hasSpace'] as const) natural(data.mapItems[key], 'mapItems.' + key);
    if (!Array.isArray(give) || !give.length) throw Error('Lista de juego inválida: mapItems.give');
    give.forEach((n) => natural(n, 'mapItems.give'));
  }
  if (data.radar !== undefined) for (const key of ['chain', 'active'] as const) natural(data.radar[key], 'radar.' + key);
  if (data.ballPocket !== undefined) for (const key of ['at', 'slots'] as const) natural(data.ballPocket[key], 'ballPocket.' + key);
  if (data.tradeMissing !== undefined) {
    for (const key of ['items', 'forms'] as const) {
      if (!Array.isArray(data.tradeMissing[key])) throw Error('Lista de juego inválida: tradeMissing.' + key);
      data.tradeMissing[key].forEach((n) => natural(n, 'tradeMissing.' + key));
    }
  }
  if (data.wildSpecial !== undefined) {
    const special = data.wildSpecial as unknown as Record<string, Record<string, unknown> | undefined>;
    for (const [section, keys] of Object.entries(wildSpecial))
      for (const key of keys.split(' ')) natural(special[section]?.[key], 'wildSpecial.' + section + '.' + key);
    natural(data.wildSpecial.gardenMap, 'wildSpecial.gardenMap');
    if (typeof data.wildSpecial.archive !== 'string' || !data.wildSpecial.archive) throw Error('Ruta de la ROM inválida: wildSpecial');
    for (const maps of [data.wildSpecial.swarmMaps, data.wildSpecial.marshMaps]) {
      if (!Array.isArray(maps) || !maps.length) throw Error('Lista de mapas inválida');
      maps.forEach((map) => natural(map, 'wildSpecial'));
    }
  }
  if (data.undergroundMaps !== undefined) {
    if (!Array.isArray(data.undergroundMaps)) throw Error('Mapas del Subsuelo inválidos');
    data.undergroundMaps.forEach((map) => natural(map, 'undergroundMaps'));
  }
  if (data.fillerMaps !== undefined) {
    if (!Array.isArray(data.fillerMaps)) throw Error('Mapas de relleno inválidos');
    data.fillerMaps.forEach((map) => natural(map, 'fillerMaps'));
  }
  if (data.playerSprites !== undefined) {
    for (const look of ['boy', 'girl'] as const) {
      if (!Array.isArray(data.playerSprites[look])) throw Error('Dibujos del protagonista inválidos');
      data.playerSprites[look].forEach((sprite) => natural(sprite, 'playerSprites'));
    }
  }
  if (data.setup?.outOfBall !== undefined) {
    natural(data.setup.outOfBall, 'outOfBall');
    if (data.setupSize === undefined || data.setup.outOfBall + 4 > data.setupSize) throw Error('outOfBall fuera del combate');
  }
  if (data.repel && data.repel.part > 255) throw Error('Parte del Repelente inválida');
  if (data.repel?.at !== undefined) natural(data.repel.at, 'repel.at');
  for (const list of [data.halves, data.saving, data.saves, data.badges, data.commands]) {
    if (list !== undefined && (!Array.isArray(list) || !list.length)) throw Error('Lista de juego inválida');
  }
  data.halves?.forEach((n) => natural(n, 'halves'));
  data.saving?.forEach((n) => natural(n, 'saving'));
  data.badges?.forEach((n) => natural(n, 'badges'));
  data.commands?.forEach((n) => natural(n, 'commands'));
  for (const bytes of data.saves ?? []) {
    if (!Array.isArray(bytes) || !bytes.length) throw Error('Orden de guardado inválida');
    for (const byte of bytes) {
      natural(byte, 'saves');
      if (byte > 255) throw Error('Byte inválido');
    }
  }
  return data;
}

/**
 * ¿Están todos los datos? Al que le falte alguno solo se le ofrece lo que recibe los datos de su programa: los demás
 * módulos del motor usan los números de `game` y en su memoria leerían, o escribirían, donde no es.
 */
export function isComplete(program: Program): program is Game {
  const fields = program as unknown as Record<string, unknown>;
  return [...Object.keys(structures), ...numbers, ...lists, 'archives', 'version', 'mapItems'].every((key) => fields[key] !== undefined);
}

function complete(program: Program): Game {
  if (!isComplete(program)) throw Error('Faltan datos del juego');
  return program;
}

/** HeartGold y SoulSilver, que comparten programa: en `soul-silver.json`, las rutas que en la suya son otras. Los datos no cambian al activar otra sesión. */
export const game = complete(parseGame(raw));
const platinum = parseGame(pt);
/** Diamante y Perla, también un solo programa: en `pearl.json`, las rutas que en la ROM de Perla son otras. */
const programs = new Map<string, Program>([
  ['heart-gold', game],
  ['soul-silver', parseGame({ ...raw, archives: { ...raw.archives, ...soulSilver.archives } })],
  ['platinum', platinum],
  ['diamond', parseGame(dp)],
  ['pearl', parseGame({ ...dp, archives: { ...dp.archives, ...pearl.archives } })],
]);

export function dataFor(id: string): Program {
  const program = programs.get(id);
  if (!program) throw Error('Juego desconocido: ' + id);
  return program;
}

export const dataForMatch = (match: EngineMatch) => dataFor(match.gameId);
