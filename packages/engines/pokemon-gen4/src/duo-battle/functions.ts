// Las funciones del juego que hacen falta para un combate en pareja (ADR 0038), por su huella. En cada una, entre
// paréntesis, su nombre en github.com/pret/pokeheartgold. Donde hay varias huellas, las de detrás son las de Platino y Diamante,
// que ahí son otro código: medidas en `CPUS`, `CPUE` y `ADAS`, y ninguna aparece en los juegos de la otra. Si falta una sola,
// en esa versión no hay combates en pareja y no se toca nada.
import { alternativeAt, findAlternative, type Patch } from '../patterns';
import type { MemoryView } from '@ss-link/core';
import { CodeFinder } from '@ss-link/system-nds';

export const PRINTS = {
  // La conexión entre consolas. Las ocho primeras se sustituyen; el resto se llama.
  // Las de Platino llevan una comprobación de más (si se está a solas), que se va con lo sustituido.
  /** Manda un paquete (`sub_02037030`), y las otras tres formas de mandarlo: más grande, como anfitrión, y las dos cosas. */
  sendData: [
    { print: 'b570 b082 1c05 1c0c 1c16 .... .... .... .... 2800 d102 b002 2000 bd70 2001 9000 9001', reads: 0 },
    { print: 'b570 b082 1c05 1c0c 1c16 .... .... .... .... 2800 d106 .... .... 2800 d102 b002 2000 bd70 2001 9000 9001', reads: 0 },
  ],
  sendHuge: [
    { print: 'b570 b082 1c05 1c0c 1c16 .... .... .... .... 2800 d102 b002 2000 bd70 2001 9000 2000', reads: 0 },
    { print: 'b570 b082 1c05 1c0c 1c16 .... .... .... .... 2800 d106 .... .... 2800 d102 b002 2000 bd70 2001 9000 2000', reads: 0 },
  ],
  sendDataServer: [
    {
      print:
        'b570 b082 1c05 1c0c 1c16 .... .... 2800 d004 .... .... b002 2000 bd70 2000 .... .... 2800 d102 b002 2000 bd70 .... .... 2801 d106 1c28 1c21 1c32 .... .... b002 bd70 2001 9000 9001',
      reads: 0,
    },
    {
      print:
        'b570 b082 1c05 1c0c 1c16 .... .... 2800 d004 .... .... b002 2000 bd70 2000 .... .... 2800 d106 .... .... 2800 d102 b002 2000 bd70 .... .... 2801 d106 1c28 1c21 1c32 .... .... b002 bd70 2001 9000 9001',
      reads: 0,
    },
  ],
  sendHugeServer: [
    {
      print:
        'b570 b082 1c05 1c0c 1c16 .... .... 2800 d004 .... .... b002 2000 bd70 2000 .... .... 2800 d102 b002 2000 bd70 .... .... 2801 d106 1c28 1c21 1c32 .... .... b002 bd70 2001 9000 2000',
      reads: 0,
    },
    {
      print:
        'b570 b082 1c05 1c0c 1c16 .... .... 2800 d004 .... .... b002 2000 bd70 2000 .... .... 2800 d106 .... .... 2800 d102 b002 2000 bd70 .... .... 2801 d106 1c28 1c21 1c32 .... .... b002 bd70 2001 9000 2000',
      reads: 0,
    },
  ],
  /** Qué número de jugador soy (`sub_0203769C`). */
  netId: [
    { print: 'b508 480c 6880 2800 d011 .... .... .... .... 2800', reads: 0 },
    { print: 'b508 480f 6880 2800 d017 .... .... .... .... 2800', reads: 0 },
    { print: 'b508 480e 6840 2800 d015 .... .... 2813 db08', reads: 0 },
  ],
  /** Cuántos hay conectados (`sub_02037454`). */
  connectedCount: [{ print: 'b538 2400 1c25 0428 0c00 .... .... 2800 d000 1c64 1c6d 2d08 dbf5 1c20 bd38', reads: 10 }],
  /** Si un jugador está conectado (`sub_020373B4`). */
  isConnected: [
    { print: 'b510 1c04 4823 6880 2800 d101 2000 bd10 .... .... .... .... 2800', reads: 0 },
    { print: 'b510 1c04 4824 6840 2800 d101 2000 bd10 .... .... 2813 db15', reads: 0 },
  ],
  /** Cuánto sitio queda para mandar (`sub_02037190`). El juego espera a que esté todo libre. En Diamante hay otras dos iguales, para otras colas: se distingue por la que va detrás. */
  sendRoom: [
    { print: '4802 4b03 6881 4803 1808 4718', reads: 0 },
    { print: '4802 4b03 6841 4803 1808 4718 .... .... .... .... .... .... b510 9c02', reads: 0 },
  ],

  /** El tamaño de un tipo de paquete, o 0xFFFF si cambia (`sub_020341DC`). */
  packetSize: [
    { print: 'b538 1c05 2400 2d16 da05 200c 1c29 4341 4813 5840', reads: 0 },
    { print: 'b538 1c05 2400 2d16 da05 200c 1c29 4341 4812 5840', reads: 0 },
  ],
  /** Si un tipo de paquete tiene un sitio propio donde dejarlo (`sub_02034244`), y cuál es (`sub_02034280`). */
  hasBuffer: [{ print: '2816 da09 210c 4341 480a 5840 2800 d001 2001 4770', reads: 0 }],
  buffer: [{ print: 'b538 1c03 2b16 da07 240c 435c 4b08 1c08 591b 2100', reads: 0 }],
  /** Reparte un paquete recibido (`sub_02034170`). */
  dispatch: [{ print: 'b5f8 1c0c 1c05 1c16 1c1f 2c16 da04 200c 4341 4814', reads: 24 }],
  /** Suelta la tabla de paquetes del combate (`sub_02034154`). */
  freeCommands: [{ print: 'b508 4805 6800 2800 d004 .... .... 4802 2100 6001 bd08', reads: 2 }],
  /** El «esperar a que todos lleguen aquí»: crearlo, soltarlo y hacerlo avanzar (`sub_020379A0`, `F8` y `37ADC`). */
  syncInit: [
    { print: 'b510 4913 6809 2900 d10a 2199 0089 .... .... 490f', reads: 2 },
    { print: 'b510 4911 6809 2900 d108 4910 .... .... 490d', reads: 2 },
  ],
  syncFree: [{ print: 'b508 4804 6800 .... .... 4802 2100 6001 bd08', reads: 2 }],
  syncUpdate: [
    { print: 'b508 4814 6802 2a00 d022 4913 5c50 2800 d00b 1e49', reads: 0 },
    { print: 'b508 480a 6802 2a00 d00f 4909 5c50 2800 d00b 1e49', reads: 0 },
  ],

  // El sistema.
  /** `SysTask_CreateOnMainQueue(función, datos, prioridad)`: algo que hacer en cada fotograma. */
  startTask: [{ print: 'b538 1c05 4804 1c0c 1c13 6980 1c29 1c22 .... .... bd38', reads: 0 }],
  /** `Heap_CreateAtEnd(padre, número, tamaño)` y `Heap_Destroy(número)`. */
  createHeap: [{ print: 'b508 2303 43db .... .... bd08', reads: 0 }],
  destroyHeap: [{ print: 'b510 1c04 .... .... 2812 d101 .... .... 4817 6801', reads: 0 }],

  // El combate.
  /** `BattleSetup_New(heap, tipo)`. */
  newSetup: [
    { print: 'b5f8 b088 1c0d 2175 0089 1c06 .... .... 2275 2100', reads: 0 },
    { print: 'b5f8 b088 1c0c 2172 0089 1c05 .... .... 2272 2100', reads: 0 },
    { print: 'b5f8 1c0c 2167 0089 1c05 .... .... 2267 2100', reads: 0 },
  ],
  /** Pone en él la partida del jugador, con los Pokémon que lleva (`sub_020522F0(setup, mapa, huecos)`). */
  fillLinkSetup: [{ print: 'b570 1c0c 1c05 68e0 1c16 .... .... 1c02 1c28 1c21', reads: 0x16, inner: { load: 0x22, getter: 0x24 } }],
  /** `EnemyTrainerSet_Init(setup, partida, heap)`: los equipos de los entrenadores. */
  loadTrainers: [
    { print: 'b5f8 b092 9201 4a29 9000 1c0c 9b01 2001 .... .... .... 9004', reads: 0 },
    { print: 'b5f8 b092 9201 4a29 9000 1c0c 9b01 2001 211a .... .... 9004', reads: 0 },
  ],
  /** `BattleSetup_SetAllySideBattlersToPlayer(setup)`: los dos de tu lado, con el aspecto del jugador. */
  allySide: [{ print: 'b510 1c04 30f8 6800 .... .... 1c21 3129 7008 1c20', reads: 0 }],
  /** La entrada al combate y su música (`BattleSetup_GetWildTransitionEffect` y `…Music`). En Platino empiezan igual y van seguidas: se distinguen por lo que hay detrás. */
  transition: [
    { print: 'b510 1c04 .... .... 1c21 .... .... bd10 2001 4770', reads: 0 },
    { print: 'b510 1c04 .... .... 1c21 .... .... bd10 b510 1c04', reads: 0 },
  ],
  music: [
    { print: 'b570 1c05 .... .... 1c29 1c06 .... .... 1c04 2007', reads: 0 },
    { print: 'b510 1c04 .... .... 1c21 .... .... bd10 383e 2121', reads: 0 },
    { print: 'b510 1c04 .... .... 1c21 .... .... bd10 383e 211d', reads: 0 },
  ],
  /** `Encounter_New(setup, entrada, música, resultado)` y `Encounter_Delete(encuentro)`. */
  newEncounter: [{ print: 'b5f8 1c05 1c0e 200b 2114 1c17 1c1c .... .... 6004', reads: 0 }],
  freeEncounter: [{ print: 'b510 1c04 6920 .... .... 1c20 .... .... bd10', reads: 0 }],
  /** `Task_StartEncounter`: la tarea de un combate de la historia; y `CallTask_StartEncounter`, por donde pasan todos. */
  encounterTask: [
    { print: 'b5f8 1c07 .... .... 1c05 1c38 .... .... 1c06 1c38 .... .... 1c04 6820', reads: 0x124 },
    { print: 'b5f8 1c07 .... .... 1c06 1c38 .... .... 1c05 1c38 .... .... 1c04 6820 2805 d87a', reads: 0x11c },
    { print: 'b5f8 1c07 .... .... 1c06 1c38 .... .... 1c05 1c38 .... .... 1c04 6820 2805 d86f', reads: 0x104 },
  ],
  callEncounter: [{ print: 'b510 1c04 1c08 1c11 1c1a 9b02 .... .... 1c02 4902 1c20 .... .... bd10', reads: 18 }],
  /** `Task_StartBattle`: la tarea que está en marcha durante cualquier combate. */
  battleTask: [{ print: 'b570 1c04 .... .... 1c05 1c20 .... .... 1c06 1c20', reads: 0 }],
  /** `FieldSystem_CreateTask(mapa, función, datos)` y `TaskManager_Jump(tarea, función, datos)`. */
  createFieldTask: [{ print: 'b570 1c05 6928 1c0c 1c16 2800 d001 .... .... 1c28', reads: 0 }],
  jumpTask: [{ print: 'b510 1c04 6061 2000 60a0 60e2 6960 2800 d100 d004', reads: 0 }],
  /** `Task_Blackout`: perder, y aparecer en el Centro Pokémon. */
  blackout: [
    { print: 'b5f8 b086 1c06 .... .... 1c05 1c30 .... .... 1c04', reads: 0 },
    { print: 'b5f8 b086 1c05 .... .... 1c06 1c28 .... .... 1c04 6820 2806 d878', reads: 0 },
  ],
  // Subir de nivel.
  /** `GetMonData(pokémon, qué, 0)` y `SetMonData(pokémon, qué, dónde está el valor)`. */
  getMon: [{ print: 'b570 1c05 88a8 1c0c 1c16 07c0 0fc0 d11b 1c28 682a', reads: 0 }],
  setMon: [{ print: 'b570 1c05 88a8 1c0c 1c16 07c0 0fc0 d122 1c28 682a', reads: 0 }],
  /** `Pokemon_TryLevelUp(pokémon)`: 1 si con su experiencia le toca otro nivel, y se lo pone. */
  tryLevelUp: [{ print: 'b538 b082 2105 2200 1c04 .... .... 0400 0c05 1c20', reads: 0 }],
  /** `CalcMonLevelAndStats(pokémon)`: antes de las estadísticas pone el nivel que toca por la experiencia, de golpe. */
  calcStats: [{ print: 'b538 1c05 .... .... 1c04 1c28 .... .... 9000 1c28', reads: 0 }],
  /** `MonTryLearnMoveOnLevelUp(pokémon, por dónde va, movimiento)`: 0, ninguno más; 0xFFFF, no hay hueco. */
  learnMove: [{ print: 'b5f8 b084 1c07 1c0d 2000 212c 9200 9002 .... .... 1c04', reads: 0 }],
  /**
   * `MonSetMoveInSlot_ResetPpUp(pokémon, movimiento, hueco)`. Diamante no la tiene: es `BoxMonSetMoveInSlot`, que deja los PP
   * extra del movimiento de antes. Quien la llame los pone antes a cero.
   */
  setMove: [
    { print: 'b570 b082 1c14 1c05 1c0e .... .... 2000 1c21 9000', reads: 0 },
    { print: 'b40f b538 1c14 1c21 3136 aa05 1c05', reads: 0 },
  ],
  /** `Party_Copy(de, a)`. */
  copyParty: [
    { print: 'b418 1c04 1c0b 22b6 cc03 c303 1e52 d1fb bc18 4770', reads: 0 },
    { print: 'b418 1c04 1c0b 22b2 cc03 c303 1e52 d1fb bc18 4770', reads: 0 },
  ],
  createTrainerMon: [
    { print: 'b40f b510 b084 2301 9300 9b0a 1c04 9301 2300 9302 9303 .... .... 1c20 21af aa09', reads: 0 },
    { print: 'b40f b510 b084 2301 9300 9b0a 1c04 9301 2300 9302 9303 .... .... 1c20 21ae aa09', reads: 0 },
  ],
  initMoves: [{ print: 'b5f8 b082 1c05 2000 212c .... .... 9000 1c28 .... .... 9001 1c28 2105', reads: 0 }],
  levelExp: [{ print: 'b510 1c0c 2115 .... .... 1c21 .... .... bd10', reads: 0 }],
} as const;

/** `beq` pasa a ser `b`, al mismo sitio: la comprobación sale siempre que no. */
const jump = (print: string, at: number, distance: number): Patch => ({ print, at, bytes: Uint8Array.of(distance, 0xe0) });

/**
 * `BattleSystem_IsInFrontier`: con el tipo de combate que usamos, el juego cree estar en la Frontera Batalla, y la
 * pantalla táctil sale con el fondo de allí. Solo decide eso: el fondo, sus baldosas y sus colores. Va en el código del
 * combate, que se carga con cada uno: se busca entonces, y no hace falta para jugar.
 * Donde no hay una función, son los siete sitios que miran el tipo del combate para dibujar esa pantalla. Se usa la primera
 * alternativa que aparece entera.
 */
export const FRONTIER_CHECKS: readonly (readonly Patch[])[] = [
  [
    {
      print: 'b508 .... .... 2180 1c02 420a d004 0189 4208 d101 2001 bd08 2000 bd08',
      bytes: Uint8Array.of(0x00, 0x20, 0x70, 0x47), // movs r0, #0; bx lr
    },
  ],
  [
    jump('2180 4208 d005 0060 5a38 2831 d101 21aa e001', 4, 5), // el fondo
    jump('2480 4220 d001 34d4 e000 24f2 2102 2005 0209', 4, 1), // sus colores
    jump('2280 4210 d002 1c11 31d5 e009 9805 0081', 4, 2), // los de los movimientos al acelerar
    jump('2180 4208 6e71 d005 9807 2240 68c0', 6, 5), // cuántos
    jump('2180 4208 d001 21a9 e000 211c 2000', 4, 1), // sus baldosas
    jump('2180 4208 6e68 d00b 1c21 2220', 6, 11), // y al pasar de unos colores a otros, y volver
    jump('2180 4208 6e28 d00b 1c21 2220', 6, 11),
  ],
];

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

/** El resultado dice qué falta, para poder arreglar una versión nueva. */
export function findBattleCode(view: MemoryView): BattleCode | { missing: string[] } {
  const code = new CodeFinder(view);
  const fn = {} as Record<BattleFunction, number>;
  const missing: string[] = [];
  const reads = {} as Record<BattleFunction, number>;
  const find = (name: BattleFunction, where?: (address: number, offset: number) => boolean) => {
    const hit = findAlternative<number>(code, PRINTS[name], where);
    if (!hit) missing.push(name);
    else {
      fn[name] = hit.at;
      reads[name] = hit.reads;
    }
  };
  // Estas empiezan igual que otras: se reconocen por a quién llaman, quién las llama o qué dato usan.
  const special: BattleFunction[] = ['connectedCount', 'freeCommands', 'syncFree', 'callEncounter', 'freeEncounter'];
  for (const name of FUNCTIONS) if (!special.includes(name)) find(name);
  const commandsPointer = fn.dispatch === undefined ? null : code.pointerAt(fn.dispatch + reads.dispatch);
  const syncPointer = fn.syncInit === undefined ? null : code.pointerAt(fn.syncInit + reads.syncInit);
  find('connectedCount', (at, offset) => code.callAt(at + offset) === fn.isConnected);
  find('freeCommands', (at, offset) => code.pointerAt(at + offset) === commandsPointer);
  find('syncFree', (at, offset) => code.pointerAt(at + offset) === syncPointer);
  find('callEncounter', (at, offset) => code.pointerAt(at + offset) === (fn.encounterTask | 1));
  const encounterTaskAt = fn.callEncounter === undefined ? null : code.literalAt(fn.callEncounter + reads.callEncounter);
  const calls = Array.from({ length: (reads.encounterTask ?? 0) / 2 }, (_, i) => code.callAt(fn.encounterTask + i * 2));
  find('freeEncounter', (at) => calls.includes(at));
  if (commandsPointer === null) missing.push('commandsPointer');
  if (syncPointer === null) missing.push('syncPointer');
  if (encounterTaskAt === null) missing.push('encounterTaskAt');
  if (missing.length > 0 || commandsPointer === null || syncPointer === null || encounterTaskAt === null) return { missing };
  return { fn, encounterTaskAt, commandsPointer, syncPointer };
}

/** Esas direcciones en palabras, para dejarlas junto a nuestro código dentro del juego. */
export const packCode = (code: BattleCode): number[] => [
  ...FUNCTIONS.map((name) => code.fn[name]),
  code.encounterTaskAt,
  code.commandsPointer,
  code.syncPointer,
];
export const PACKED_WORDS = FUNCTIONS.length + 3;

/**
 * Un estado guardado trae puesto nuestro código, y las funciones cambiadas ya no tienen su huella: sus direcciones se leen
 * de lo que se dejó. Solo valen si todas las que no se cambian (`replaced`) siguen siendo las que dicen ser.
 */
export function unpackCode(words: readonly number[], view: MemoryView, replaced: ReadonlySet<BattleFunction>): BattleCode | null {
  if (words.length !== PACKED_WORDS) return null;
  // Los estados del ADR 0038 guardaban los tres punteros justo antes del espacio ahora ocupado
  // por las huellas nuevas. Estas funciones siguen intactas y se pueden localizar en ese mismo estado.
  if (words.slice(-3).every((word) => word === 0)) {
    const finder = new CodeFinder(view);
    const extra = [PRINTS.createTrainerMon, PRINTS.initMoves, PRINTS.levelExp].map((print) => findAlternative<number>(finder, print)?.at ?? 0);
    if (extra.includes(0)) return null;
    words = [...words.slice(0, -6), ...extra, ...words.slice(-6, -3)];
  }
  const fn = Object.fromEntries(FUNCTIONS.map((name, i) => [name, words[i]])) as Record<BattleFunction, number>;
  const matches = (name: BattleFunction) => alternativeAt<(typeof PRINTS)[BattleFunction][number]>(view, fn[name], PRINTS[name]) !== undefined;
  if (!FUNCTIONS.every((name) => (replaced.has(name) ? view.contains(fn[name], 12) : matches(name)))) return null;
  const [encounterTaskAt, commandsPointer, syncPointer] = words.slice(FUNCTIONS.length);
  return { fn, encounterTaskAt, commandsPointer, syncPointer };
}

// ---- Los salvajes en pareja (ADR 0050). Son aparte: si faltan, los combates contra entrenadores siguen igual.

const WILD_PRINTS = {
  /** `Task_WildEncounter`: la tarea de un encuentro con un salvaje, que guarda su paso en su entorno (`WildEncounter`). */
  wildTask: [
    { print: 'b570 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2805 d870 1800 4478 88c0 0400 1400 4487', reads: 0 },
    // Platino: `FieldTask_WildEncounter`, con un paso más por el Pokéradar.
    { print: 'b570 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2806 d900 e0b7 1800 4478 88c0 0400 1400 4487', reads: 0 },
  ],
  /**
   * `sub_02050B08(mapa, combate)`: empieza un encuentro de andar (hierba, cuevas, Surf). Los de pescar, Golpe Cabeza, Golpe
   * Roca y Dulce Aroma pasan por otra (`FieldSystem_StartForcedWildBattle`), que no se toca: se juegan a solas. `reads`:
   * la instrucción que lee la tarea de un salvaje corriente (ni Safari ni Concurso de Bichos).
   */
  walkEncounter: [
    { print: 'b5f8 1c05 68e8 1c0c .... .... 9000 1c20 .... .... 1c06 1c20 .... .... 1c07 9800', reads: 0x70 },
    // Platino: `Encounter_NewVsWild`. Allí, pescar, Dulce Aroma y los del Gran Pantano pasan por otras.
    { print: 'b570 1c05 68e8 1c0c .... .... .... .... 2800 d012 1c20 .... .... 1c06 1c20 .... .... 1c02 1c20 1c31 2300 .... .... 1c02 490b', reads: 0x56 },
  ],
  /** `CreateMonWithNature(pokémon, especie, nivel, IV, naturaleza)`: como crea el juego un salvaje (IV 0x20, al azar). */
  createMon: [{ print: 'b5f8 b086 9204 9305 9c0c 1c06 1c0f .... .... 1c05 .... .... 0400 4305 1c28 .... .... 4284 d1f3', reads: 0 }],
} as const;
/**
 * Con `Save_Roamers_Get(partida)`: los errantes, y con ellos los pasos que le quedan al Repelente. Solo se distingue de las
 * que dan otras partes de la partida por su número (`part`), que es de cada programa: la 21 de HG/SS es otra cosa en Platino.
 */
export const wildPrints = (part: number) => ({ ...WILD_PRINTS, roamers: [{ print: `4b01 21${part.toString(16).padStart(2, '0')} 4718 46c0`, reads: 0 }] });
export type WildFunction = keyof ReturnType<typeof wildPrints>;

export interface WildCode {
  fn: Record<WildFunction, number>;
  /** Dónde está escrito a qué tarea pasa un encuentro de andar. */
  wildTaskAt: number;
}

/** Las funciones de los salvajes en pareja, o null si en esta versión no están todas. `part`: la parte de la partida con el Repelente. */
export function findWildCode(view: MemoryView, part: number): WildCode | null {
  const code = new CodeFinder(view);
  const prints = wildPrints(part);
  const [wildTask, walk, createMon, roamers] = (['wildTask', 'walkEncounter', 'createMon', 'roamers'] as const).map((name) =>
    findAlternative<number>(code, prints[name]),
  );
  if (!wildTask || !walk || !createMon || !roamers || code.pointerAt(walk.at + walk.reads) !== (wildTask.at | 1)) return null;
  const fn = { wildTask: wildTask.at, walkEncounter: walk.at, createMon: createMon.at, roamers: roamers.at };
  return { fn, wildTaskAt: code.literalAt(walk.at + walk.reads)! };
}

/** Las direcciones de los salvajes en palabras, para dejarlas junto a las otras. Sin ellas, ceros. */
export const packWild = (wild: WildCode | null): number[] =>
  wild ? [wild.fn.wildTask, wild.fn.walkEncounter, wild.fn.createMon, wild.fn.roamers, wild.wildTaskAt] : [0, 0, 0, 0, 0];
export const WILD_WORDS = 5;

/**
 * Con nuestro código ya puesto (un estado guardado), el encuentro de andar ya no elige la tarea del salvaje, sino la
 * nuestra: valen las direcciones que se dejaron si las funciones siguen teniendo su huella y el literal está donde se dijo.
 */
export function unpackWild(words: readonly number[], view: MemoryView, part: number): WildCode | null {
  if (words.length !== WILD_WORDS) return null;
  const [wildTask, walkEncounter, createMon, roamers, wildTaskAt] = words;
  const fn: Record<WildFunction, number> = { wildTask, walkEncounter, createMon, roamers };
  const prints = wildPrints(part);
  const matches = (name: WildFunction) => alternativeAt<{ print: string; reads: number }>(view, fn[name], prints[name]) !== undefined;
  const walk = alternativeAt(view, walkEncounter, prints.walkEncounter);
  if (!walk || !(Object.keys(fn) as WildFunction[]).every(matches) || new CodeFinder(view).literalAt(walkEncounter + walk.reads) !== wildTaskAt) return null;
  return { fn, wildTaskAt };
}

/**
 * `Save_Pokedex_Get(partida)`: la Pokédex de la partida, para apuntar lo visto y lo capturado en los salvajes en pareja.
 * `fillLinkSetup` llama a la función que prepara el combate por conexión (`+0x16`), y esa a `Save_Pokedex_Get` (`+0x24`),
 * justo después de leer la partida del mapa (`ldr r0, [r0, #0xc]`). Null si no está así.
 */
export function findPokedexGetter(view: MemoryView, fillLinkSetup: number): number | null {
  const code = new CodeFinder(view);
  const option = alternativeAt(view, fillLinkSetup, PRINTS.fillLinkSetup);
  if (!option) return null;
  const inner = code.callAt(fillLinkSetup + option.reads);
  if (inner === null || view.u16(inner + option.inner.load) !== 0x68c0) return null;
  return code.callAt(inner + option.inner.getter);
}
