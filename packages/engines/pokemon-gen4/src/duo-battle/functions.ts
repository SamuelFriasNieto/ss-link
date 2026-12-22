// Las funciones de HeartGold/SoulSilver que hacen falta para un combate en pareja (ADR 0038), por su huella. En cada una,
// entre paréntesis, su nombre en github.com/pret/pokeheartgold. Si falta una sola, en esa versión no hay combates en
// pareja y no se toca nada.
import { game } from '../game';
import type { MemoryView } from '@ss-link/core';
import { CodeFinder, fingerprint } from '@ss-link/system-nds';

export const PRINTS = {
  // La conexión entre consolas. Las ocho primeras se sustituyen; el resto se llama.
  /** Manda un paquete (`sub_02037030`), y las otras tres formas de mandarlo: más grande, como anfitrión, y las dos cosas. */
  sendData: 'b570 b082 1c05 1c0c 1c16 .... .... .... .... 2800 d102 b002 2000 bd70 2001 9000 9001',
  sendHuge: 'b570 b082 1c05 1c0c 1c16 .... .... .... .... 2800 d102 b002 2000 bd70 2001 9000 2000',
  sendDataServer:
    'b570 b082 1c05 1c0c 1c16 .... .... 2800 d004 .... .... b002 2000 bd70 2000 .... .... 2800 d102 b002 2000 bd70 .... .... 2801 d106 1c28 1c21 1c32 .... .... b002 bd70 2001 9000 9001',
  sendHugeServer:
    'b570 b082 1c05 1c0c 1c16 .... .... 2800 d004 .... .... b002 2000 bd70 2000 .... .... 2800 d102 b002 2000 bd70 .... .... 2801 d106 1c28 1c21 1c32 .... .... b002 bd70 2001 9000 2000',
  /** Qué número de jugador soy (`sub_0203769C`). */
  netId: 'b508 480c 6880 2800 d011 .... .... .... .... 2800',
  /** Cuántos hay conectados (`sub_02037454`). */
  connectedCount: 'b538 2400 1c25 0428 0c00 .... .... 2800 d000 1c64 1c6d 2d08 dbf5 1c20 bd38',
  /** Si un jugador está conectado (`sub_020373B4`). */
  isConnected: 'b510 1c04 4823 6880 2800 d101 2000 bd10 .... .... .... .... 2800',
  /** Cuánto sitio queda para mandar (`sub_02037190`). El juego espera a que esté todo libre. */
  sendRoom: '4802 4b03 6881 4803 1808 4718',

  /** El tamaño de un tipo de paquete, o 0xFFFF si cambia (`sub_020341DC`). */
  packetSize: 'b538 1c05 2400 2d16 da05 200c 1c29 4341 4813 5840',
  /** Si un tipo de paquete tiene un sitio propio donde dejarlo (`sub_02034244`), y cuál es (`sub_02034280`). */
  hasBuffer: '2816 da09 210c 4341 480a 5840 2800 d001 2001 4770',
  buffer: 'b538 1c03 2b16 da07 240c 435c 4b08 1c08 591b 2100',
  /** Reparte un paquete recibido (`sub_02034170`). */
  dispatch: 'b5f8 1c0c 1c05 1c16 1c1f 2c16 da04 200c 4341 4814',
  /** Suelta la tabla de paquetes del combate (`sub_02034154`). */
  freeCommands: 'b508 4805 6800 2800 d004 .... .... 4802 2100 6001 bd08',
  /** El «esperar a que todos lleguen aquí»: crearlo, soltarlo y hacerlo avanzar (`sub_020379A0`, `F8` y `37ADC`). */
  syncInit: 'b510 4913 6809 2900 d10a 2199 0089 .... .... 490f',
  syncFree: 'b508 4804 6800 .... .... 4802 2100 6001 bd08',
  syncUpdate: 'b508 4814 6802 2a00 d022 4913 5c50 2800 d00b 1e49',

  // El sistema.
  /** `SysTask_CreateOnMainQueue(función, datos, prioridad)`: algo que hacer en cada fotograma. */
  startTask: 'b538 1c05 4804 1c0c 1c13 6980 1c29 1c22 .... .... bd38',
  /** `Heap_CreateAtEnd(padre, número, tamaño)` y `Heap_Destroy(número)`. */
  createHeap: 'b508 2303 43db .... .... bd08',
  destroyHeap: 'b510 1c04 .... .... 2812 d101 .... .... 4817 6801',

  // El combate.
  /** `BattleSetup_New(heap, tipo)`. */
  newSetup: 'b5f8 b088 1c0d 2175 0089 1c06 .... .... 2275 2100',
  /** Pone en él la partida del jugador, con los Pokémon que lleva (`sub_020522F0(setup, mapa, huecos)`). */
  fillLinkSetup: 'b570 1c0c 1c05 68e0 1c16 .... .... 1c02 1c28 1c21',
  /** `EnemyTrainerSet_Init(setup, partida, heap)`: los equipos de los entrenadores. */
  loadTrainers: 'b5f8 b092 9201 4a29 9000 1c0c 9b01 2001 211b .... .... 9004',
  /** `BattleSetup_SetAllySideBattlersToPlayer(setup)`: los dos de tu lado, con el aspecto del jugador. */
  allySide: 'b510 1c04 30f8 6800 .... .... 1c21 3129 7008 1c20',
  /** La entrada al combate y su música (`BattleSetup_GetWildTransitionEffect` y `…Music`). */
  transition: 'b510 1c04 .... .... 1c21 .... .... bd10 2001 4770',
  music: 'b570 1c05 .... .... 1c29 1c06 .... .... 1c04 2007',
  /** `Encounter_New(setup, entrada, música, resultado)` y `Encounter_Delete(encuentro)`. */
  newEncounter: 'b5f8 1c05 1c0e 200b 2114 1c17 1c1c .... .... 6004',
  freeEncounter: 'b510 1c04 6920 .... .... 1c20 .... .... bd10',
  /** `Task_StartEncounter`: la tarea de un combate de la historia; y `CallTask_StartEncounter`, por donde pasan todos. */
  encounterTask: 'b5f8 1c07 .... .... 1c05 1c38 .... .... 1c06 1c38 .... .... 1c04 6820',
  callEncounter: 'b510 1c04 1c08 1c11 1c1a 9b02 .... .... 1c02 4902 1c20 .... .... bd10',
  /** `Task_StartBattle`: la tarea que está en marcha durante cualquier combate. */
  battleTask: 'b570 1c04 .... .... 1c05 1c20 .... .... 1c06 1c20',
  /** `FieldSystem_CreateTask(mapa, función, datos)` y `TaskManager_Jump(tarea, función, datos)`. */
  createFieldTask: 'b570 1c05 6928 1c0c 1c16 2800 d001 .... .... 1c28',
  jumpTask: 'b510 1c04 6061 2000 60a0 60e2 6960 2800 d100 d004',
  /** `Task_Blackout`: perder, y aparecer en el Centro Pokémon. */
  blackout: 'b5f8 b086 1c06 .... .... 1c05 1c30 .... .... 1c04',
  // Subir de nivel.
  /** `GetMonData(pokémon, qué, 0)` y `SetMonData(pokémon, qué, dónde está el valor)`. */
  getMon: 'b570 1c05 88a8 1c0c 1c16 07c0 0fc0 d11b 1c28 682a',
  setMon: 'b570 1c05 88a8 1c0c 1c16 07c0 0fc0 d122 1c28 682a',
  /** `Pokemon_TryLevelUp(pokémon)`: 1 si con su experiencia le toca otro nivel, y se lo pone. */
  tryLevelUp: 'b538 b082 2105 2200 1c04 .... .... 0400 0c05 1c20',
  /** `CalcMonLevelAndStats(pokémon)`: antes de las estadísticas pone el nivel que toca por la experiencia, de golpe. */
  calcStats: 'b538 1c05 .... .... 1c04 1c28 .... .... 9000 1c28',
  /** `MonTryLearnMoveOnLevelUp(pokémon, por dónde va, movimiento)`: 0, ninguno más; 0xFFFF, no hay hueco. */
  learnMove: 'b5f8 b084 1c07 1c0d 2000 212c 9200 9002 .... .... 1c04',
  /** `MonSetMoveInSlot_ResetPpUp(pokémon, movimiento, hueco)`. */
  setMove: 'b570 b082 1c14 1c05 1c0e .... .... 2000 1c21 9000',
  /** `Party_Copy(de, a)`. */
  copyParty: 'b418 1c04 1c0b 22b6 cc03 c303 1e52 d1fb bc18 4770',
  createTrainerMon: 'b40f b510 b084 2301 9300 9b0a 1c04 9301 2300 9302 9303 .... .... 1c20 21af aa09',
  initMoves: 'b5f8 b082 1c05 2000 212c .... .... 9000 1c28 .... .... 9001 1c28 2105',
  levelExp: 'b510 1c0c 2115 .... .... 1c21 .... .... bd10',
} as const;

/**
 * `BattleSystem_IsInFrontier`: con el tipo de combate que usamos, el juego cree estar en la Frontera Batalla, y la
 * pantalla táctil sale con el fondo de allí. Solo decide eso: el fondo, sus baldosas y sus colores. Va en el código del
 * combate, que se carga con cada uno: se busca entonces, y no hace falta para jugar.
 */
export const FRONTIER_CHECK = fingerprint('b508 .... .... 2180 1c02 420a d004 0189 4208 d101 2001 bd08 2000 bd08');
/** Lo que se pone en su lugar: `movs r0, #0; bx lr`. */
export const NOT_FRONTIER = Uint8Array.of(0x00, 0x20, 0x70, 0x47);

export type BattleFunction = keyof typeof PRINTS;
export const FUNCTIONS = Object.keys(PRINTS) as BattleFunction[];

export interface BattleCode {
  fn: Record<BattleFunction, number>;
  /** Dónde está escrito a qué tarea pasa un combate de la historia. */
  encounterTaskAt: number;
  /** Punteros fijos: la tabla de paquetes del combate y el «esperar a todos». */
  commandsPointer: number;
  syncPointer: number;
}

/** En `callEncounter`, la instrucción que lee la dirección de la tarea. */
const READS_TASK = 9 * 2;
/** En `dispatch`, la que lee el puntero a la tabla de paquetes del combate. */
const READS_COMMANDS = 12 * 2;

/** Lo que ocupa `Task_StartEncounter`, redondeado hacia arriba. */
const ENCOUNTER_TASK_SIZE = 0x124;

/** El resultado dice qué falta, para poder arreglar una versión nueva. */
export function findBattleCode(view: MemoryView): BattleCode | { missing: string[] } {
  const code = new CodeFinder(view);
  const fn = {} as Record<BattleFunction, number>;
  const missing: string[] = [];
  const find = (name: BattleFunction, where?: (address: number) => boolean) => {
    const at = code.only(fingerprint(PRINTS[name]), where);
    if (at === null) missing.push(name);
    else fn[name] = at;
  };
  // Estas empiezan igual que otras: se reconocen por a quién llaman, quién las llama o qué dato usan.
  const special: BattleFunction[] = ['connectedCount', 'freeCommands', 'syncFree', 'callEncounter', 'freeEncounter'];
  for (const name of FUNCTIONS) if (!special.includes(name)) find(name);
  const commandsPointer = fn.dispatch === undefined ? null : code.pointerAt(fn.dispatch + READS_COMMANDS);
  const syncPointer = fn.syncInit === undefined ? null : code.pointerAt(fn.syncInit + 2);
  find('connectedCount', (at) => code.callAt(at + 10) === fn.isConnected);
  find('freeCommands', (at) => code.pointerAt(at + 2) === commandsPointer);
  find('syncFree', (at) => code.pointerAt(at + 2) === syncPointer);
  find('callEncounter', (at) => code.pointerAt(at + READS_TASK) === (fn.encounterTask | 1));
  const encounterTaskAt = fn.callEncounter === undefined ? null : code.literalAt(fn.callEncounter + READS_TASK);
  const calls = Array.from({ length: ENCOUNTER_TASK_SIZE / 2 }, (_, i) => code.callAt(fn.encounterTask + i * 2));
  find('freeEncounter', (at) => calls.includes(at));
  if (commandsPointer === null) missing.push('commandsPointer');
  if (syncPointer === null) missing.push('syncPointer');
  if (encounterTaskAt === null) missing.push('encounterTaskAt');
  if (missing.length > 0 || commandsPointer === null || syncPointer === null || encounterTaskAt === null) return { missing };
  return { fn, encounterTaskAt, commandsPointer, syncPointer };
}

/** Esas direcciones en palabras, para dejarlas junto a nuestro código dentro del juego. */
export const packCode = (code: BattleCode): number[] => [...FUNCTIONS.map((name) => code.fn[name]), code.encounterTaskAt, code.commandsPointer, code.syncPointer];
export const PACKED_WORDS = FUNCTIONS.length + 3;

/**
 * Un estado guardado trae puesto nuestro código, y las funciones cambiadas ya no tienen su huella: sus direcciones se leen
 * de lo que se dejó. Solo valen si todas las que no se cambian (`replaced`) siguen siendo las que dicen ser.
 */
export function unpackCode(words: readonly number[], view: MemoryView, replaced: ReadonlySet<BattleFunction>): BattleCode | null {
  if (words.length !== PACKED_WORDS) return null;
  // Los estados del ADR 0038 guardaban los tres punteros justo antes del espacio ahora ocupado
  // por las huellas nuevas. Estas funciones siguen intactas y se pueden localizar en ese mismo estado.
  if (words.slice(-3).every(word => word === 0)) {
    const finder = new CodeFinder(view);
    const extra = [PRINTS.createTrainerMon, PRINTS.initMoves, PRINTS.levelExp].map(print => finder.only(fingerprint(print)) ?? 0);
    if (extra.includes(0)) return null;
    words = [...words.slice(0, -6), ...extra, ...words.slice(-6, -3)];
  }
  const fn = Object.fromEntries(FUNCTIONS.map((name, i) => [name, words[i]])) as Record<BattleFunction, number>;
  const matches = (name: BattleFunction) => fingerprint(PRINTS[name]).every((h, i) => h === null || h === view.u16(fn[name] + i * 2));
  if (!FUNCTIONS.every((name) => (replaced.has(name) ? view.contains(fn[name], 12) : matches(name)))) return null;
  const [encounterTaskAt, commandsPointer, syncPointer] = words.slice(FUNCTIONS.length);
  return { fn, encounterTaskAt, commandsPointer, syncPointer };
}

// ---- Los salvajes en pareja (ADR 0050). Son aparte: si faltan, los combates contra entrenadores siguen igual.

export const WILD_PRINTS = {
  /** `Task_WildEncounter`: la tarea de un encuentro con un salvaje, que guarda su paso en su entorno (`WildEncounter`). */
  wildTask: 'b570 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2805 d870 1800 4478 88c0 0400 1400 4487',
  /**
   * `sub_02050B08(mapa, combate)`: empieza un encuentro de andar (hierba, cuevas, Surf). Los de pescar, Golpe Cabeza, Golpe
   * Roca y Dulce Aroma pasan por otra (`FieldSystem_StartForcedWildBattle`), que no se toca: se juegan a solas.
   */
  walkEncounter: 'b5f8 1c05 68e8 1c0c .... .... 9000 1c20 .... .... 1c06 1c20 .... .... 1c07 9800',
  /** `CreateMonWithNature(pokémon, especie, nivel, IV, naturaleza)`: como crea el juego un salvaje (IV 0x20, al azar). */
  createMon: 'b5f8 b086 9204 9305 9c0c 1c06 1c0f .... .... 1c05 .... .... 0400 4305 1c28 .... .... 4284 d1f3',
  /** `Save_Roamers_Get(partida)`: los errantes, y con ellos los pasos que le quedan al Repelente (`repelSteps`, `+0x65`). */
  roamers: `4b01 21${game.repel.part.toString(16).padStart(2, '0')} 4718 46c0`,
} as const;
export type WildFunction = keyof typeof WILD_PRINTS;

/** En `walkEncounter`, la instrucción que lee la tarea de un salvaje corriente (ni Safari ni Concurso de Bichos). */
export const WALK_READS_TASK = 0x70;

export interface WildCode {
  fn: Record<WildFunction, number>;
  /** Dónde está escrito a qué tarea pasa un encuentro de andar. */
  wildTaskAt: number;
}

/** Las funciones de los salvajes en pareja, o null si en esta versión no están todas. */
export function findWildCode(view: MemoryView): WildCode | null {
  const code = new CodeFinder(view);
  const [wildTask, walkEncounter, createMon, roamers] = (['wildTask', 'walkEncounter', 'createMon', 'roamers'] as const).map((name) => code.only(fingerprint(WILD_PRINTS[name])));
  if (wildTask === null || walkEncounter === null || createMon === null || roamers === null || code.pointerAt(walkEncounter + WALK_READS_TASK) !== (wildTask | 1)) return null;
  return { fn: { wildTask, walkEncounter, createMon, roamers }, wildTaskAt: code.literalAt(walkEncounter + WALK_READS_TASK)! };
}

/** Las direcciones de los salvajes en palabras, para dejarlas junto a las otras. Sin ellas, ceros. */
export const packWild = (wild: WildCode | null): number[] => (wild ? [wild.fn.wildTask, wild.fn.walkEncounter, wild.fn.createMon, wild.fn.roamers, wild.wildTaskAt] : [0, 0, 0, 0, 0]);
export const WILD_WORDS = 5;

/**
 * Con nuestro código ya puesto (un estado guardado), el encuentro de andar ya no elige la tarea del salvaje, sino la
 * nuestra: valen las direcciones que se dejaron si las funciones siguen teniendo su huella y el literal está donde se dijo.
 */
export function unpackWild(words: readonly number[], view: MemoryView): WildCode | null {
  if (words.length !== WILD_WORDS) return null;
  const [wildTask, walkEncounter, createMon, roamers, wildTaskAt] = words;
  const fn: Record<WildFunction, number> = { wildTask, walkEncounter, createMon, roamers };
  const matches = (name: WildFunction) => fingerprint(WILD_PRINTS[name]).every((h, i) => h === null || h === view.u16(fn[name] + i * 2));
  if (!(Object.keys(fn) as WildFunction[]).every(matches) || new CodeFinder(view).literalAt(walkEncounter + WALK_READS_TASK) !== wildTaskAt) return null;
  return { fn, wildTaskAt };
}

/**
 * `Save_Pokedex_Get(partida)`: la Pokédex de la partida, para apuntar lo visto y lo capturado en los salvajes en pareja.
 * `fillLinkSetup` llama a la función que prepara el combate por conexión (`+0x16`), y esa a `Save_Pokedex_Get` (`+0x24`),
 * justo después de leer la partida del mapa (`ldr r0, [r0, #0xc]`). Null si no está así.
 */
export function findPokedexGetter(view: MemoryView, fillLinkSetup: number): number | null {
  const code = new CodeFinder(view);
  const inner = code.callAt(fillLinkSetup + 0x16);
  if (inner === null || view.u16(inner + 0x22) !== 0x68c0) return null;
  return code.callAt(inner + 0x24);
}
