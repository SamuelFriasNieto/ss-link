// Las funciones del juego que hacen falta para un combate en pareja (ADR 0038), por su huella (ADR 0008). Dónde están en las ROMs
// europeas 1.0, en `docs/research/xy-combates.md` (rama `research/issue-454`): iguales en X y en Y.
import type { MemoryPiece, MemoryView } from '@ss-link/core';
import { ArmFinder, controlMemory, type Fingerprint, fingerprint } from '@ss-link/system-3ds';
import type { ProgramData } from '../programs';

/** De las que se cambian durante el combate, las dos primeras instrucciones van libres: un estado guardado puede traer las nuestras. */
export const NET = {
  send: fingerprint('........ ........ e88d0006 e3a02000 e3a01001'),
  sendTo: fingerprint('........ ........ e59dc010 e88d0006 e3a01001'),
  receive: fingerprint('........ ........ e1a06000 e59f9... e59d804c e59da048 e5990008'),
  receiveAny: fingerprint('........ ........ e1a06000 e59f9... e59d804c e5990008 e3500000'),
  /** Esperarse a que el otro llegue al mismo punto, y si ya ha llegado. */
  wait: fingerprint('........ ........ e1a05001 e1d401b4 e3500000'),
  waited: fingerprint('........ ........ e1a05000 1a...... e59f2... e59f1...'),
  begin: fingerprint('........ ........ e59f5... e5950008 e3500000 0a...... eb...... e3500000'),
  ready: fingerprint('........ ........ e590100c e3510000 da...... e5b01008 e5904008 e59f0...'),
  /** Cuántas consolas hay, y cuál es esta. De la primera hay otra igual en el programa: se distinguen por la función de detrás. */
  count: fingerprint(`........ ........ e5911018 e3510000 ${'........ '.repeat(18)}e59f0... e5900060 e580101c`),
  myId: fingerprint('........ ........ e3500000 0a...... e59f1... e5912000 e1520000'),
  close: fingerprint('........ ........ e5900008 e3500000 0a...... ea...... e12fff1e'),
  busy: fingerprint('........ ........ e12fff1e ........ ........ ........ e1a07000 e59f8... e1a05001'),
  /** Otra conexión, la de los datos de una pantalla: crearla, mandar y recibir. */
  createScreen: fingerprint('........ ........ e1a05001 e59f0... e59f1... e1a06002'),
  sendScreen: fingerprint('........ ........ e3a03000 e88d0006 e1a02003 e3a01001 eb......'),
  receiveScreen: fingerprint('........ ........ e1a07000 e59f8... e1a05001 e1a06002'),
  /** Si se ha cortado: se preguntan dos cosas. */
  broken: fingerprint('........ ........ e8bd4010 e1a00000 e5d0104a e3510000 01d004d5 13a00000'),
  failed: fingerprint('........ ........ e8bd4010 e1a00000 e5d0104a e3510000 01d004d4 13a00000'),
};
export type NetFunction = keyof typeof NET;
export const NET_FUNCTIONS = Object.keys(NET) as NetFunction[];
/** Lo que se cambia al principio de cada una. */
export const PATCH_SIZE = 8;

export const GAME = {
  /** Lo que hace ese evento en cada fotograma: `(evento, datos del juego)`. */
  eventStep: fingerprint('e92d41f0 e1a04000 e1a05001 e5900018 e3a08008 e3a06001'),
  /** `(montón)`: el que hay que usar. */
  heap: fingerprint('e92d4010 e59f4... e3500000 a59410cc a1510000'),
  /** Reservar para un objeto y para bytes sueltos, `(tamaño, montón)`. */
  reserve: fingerprint(
    'e92d4070 e1a05000 e5910000 e1a04001 e590101c e1a00004 e12fff31 e1a02000 e1a01005 e1a00004 e8bd4070 e3a03001 ea...... e3500802 e92d4010',
  ),
  reserveBytes: fingerprint(
    'e92d4070 e1a05000 e5910000 e1a04001 e590101c e1a00004 e12fff31 e1a02000 e1a01005 e1a00004 e8bd4070 e3a03001 ea...... e92d4070 e1a05000',
  ),
  /** Un equipo vacío y la ficha de un jugador, en `(memoria, montón)`. */
  newParty: fingerprint('e92d4070 e1a05000 e3a00000 e24dd008 e5c50019'),
  newProfile: fingerprint('e92d4010 e1a04000 e59f0... e3a01000 e5840000 e1a00004 eb...... e1a00004 e8bd8010 ........ ea...... e12fff1e'),
  /** `(preparación)`: la vacía, para volver a llenarla. */
  emptySetup: fingerprint('e92d41f0 e3a04000 e1a05000 e1a08004'),
  /** `(preparación, gestor, entrenador, otro, sitio, regla, montón)`: contra los dos. */
  againstTwo: fingerprint('e92d4ff0 e24dd00c e1a04000 e1a08001 e1a09002'),
  /** `(preparación, gestor, equipo, sitio, regla, música, montón)`: contra salvajes. Se queda una copia del equipo. */
  againstWild: fingerprint('e92d5ff0 e1a04000 e1a06001 e1b0a002 e1a0b003'),
  /** `(preparación, gestor, sitio, regla, red, 1, puesto, montón)`: contra otra consola, en el puesto 0 o en el 1. */
  fillVersus: fingerprint('e92d5fff e1a06000 e28d0038 e1a0a001 e1a0b003'),
  /** `(1)`: el momento del día, de 0 a 4, por el reloj de la consola. */
  hour: fingerprint('e92d4010 e24dd008 e1a04000 e1a0000d eb...... e1a0000d eb...... e1a0000d eb...... e3540004'),
  /** `(Pokémon)`: lo deja vacío. */
  clearMon: fingerprint('e590000c e1a00000 e92d4010 e1a04000 e5900008'),
  /** `(Pokémon, cuántos)`: le sube esos niveles, hasta el 100, y rehace sus estadísticas. */
  addLevels: fingerprint('e92d4070 e1a05001 e1a04000 eb...... e0855000 e3550064 83a05064 e1550000'),
  /** `(Pokémon)`: le quita sus movimientos y le pone los de su nivel. */
  levelMoves: fingerprint('e92d41f0 e1a05000 e3a04000 e3540004 3a...... e3a02000'),
  /** `(memoria, montón, datos)`: crea un Pokémon, con los movimientos de su nivel (`NEW_MON`). */
  newMon: fingerprint(
    'e92d4070 e1a05001 eb...... e1a04000 e59f0... e5840000 e1a00004 eb...... e1a01000 e1a00005 eb...... e5840008 e1a02000 e594000c e5941004 eb...... e1a00004 eb...... e1a05000',
  ),
  /** `(Pokémon, experiencia)`: se la pone, hasta la del nivel 100, y rehace su nivel y sus estadísticas. Los PS suben lo que los máximos, aunque esté a 0. */
  setExp: fingerprint('e92d4070 e1a04000 e590000c e1a05001 eb...... e1a06000 e594000c eb...... e1a01000 e1a00006 eb...... e3a00064 eb...... e594200c'),
  /** `(Pokémon, hueco, movimiento)`: se lo pone ahí, con todos sus PP y sin los que tuviera de más el de antes. */
  setMove: fingerprint('e92d41f0 e3510004 e1a04000 e1a05001 e1a07002 3a......'),
  /** `(equipo, Pokémon)`: lo copia detrás del último. */
  addMon: fingerprint('e92d4070 e1a05000 e1a04001 e1a00001 eb...... e3500000 1a...... e5d50018'),
};
/**
 * El evento de un combate contra entrenadores. `make`, `(gestor del juego, datos)`: lo crea y lo pone en marcha. `create`: la que crea su
 * objeto, que en `table` lee dónde está la tabla de su clase.
 */
export const EVENTS: Record<ProgramData['programId'], { make: Fingerprint; create: Fingerprint; table: number }> = {
  xy: {
    make: fingerprint('e92d4070 e1a04000 e5900018 e1a05001 eb...... e1a06000'),
    create: fingerprint('e92d4070 e1a05000 eb...... e1a01000 e3a00f9b eb......'),
    table: 0x3c,
  },
  oras: {
    make: fingerprint('e92d41f0 e1a05000 e1a07001 e5906018 e1a00006 eb...... e1a01000 e3a00e29 eb......'),
    create: fingerprint('e92d4010 eb...... e3a01000 e59fc048 e3a020ff e5801018'),
    table: 0x0c,
  },
};
/** En la tabla de su clase, lo que hace en cada fotograma. */
export const EVENT_STEP = 0x10;

export interface DuoCode extends Record<keyof typeof GAME | 'trainerEvent', number> {
  net: Record<NetFunction, number>;
  /** La clase del evento de un combate de entrenador, y en su tabla, la función de cada fotograma. */
  eventClass: number;
  stepSlot: number;
  reserveMemory: number;
}

/** Null si falta alguna. */
export function findDuoCode(program: MemoryView, programId: ProgramData['programId']): DuoCode | null {
  const finder = new ArmFinder(program);
  const find = <K extends string>(prints: Record<K, Parameters<ArmFinder['only']>[0]>) => {
    const found = Object.entries(prints).map(([name, print]) => [name, finder.only(print as never)] as const);
    return found.every(([, at]) => at !== null) ? (Object.fromEntries(found) as Record<K, number>) : null;
  };
  const [net, game, event, reserveMemory] = [find(NET), find(GAME), EVENTS[programId], controlMemory(finder)];
  const [trainerEvent, create] = [finder.only(event.make), finder.only(event.create)];
  const eventClass = create && finder.constantAt(create + event.table);
  if (!net || !game || !trainerEvent || !eventClass || reserveMemory === null) return null;
  return { ...game, trainerEvent, net, eventClass, stepSlot: eventClass + EVENT_STEP, reserveMemory };
}

/**
 * En `DllBattle`, `(combate, equipo, tabla)`: da a cada uno del equipo la experiencia y el esfuerzo de su fila. La llama lo que pasa
 * al caer un rival, en los dos juegos y cada uno con los suyos. Las dos primeras instrucciones y la de `exp/` van libres.
 */
export const DELIVER = fingerprint('........ ........ e1a07001 e1a06002 e1a0b000 ........ e1a04000 e1a0a000');
/** Una fila de esa tabla: la experiencia, seis puntos de esfuerzo de 16 bits y tres marcas. */
export const GAIN_ROW = 20;

/** Dónde está esa función en un `DllBattle` cargado, o null si no es el que se conoce. */
export const findDeliver = (battle: MemoryView): number | null => new ArmFinder(battle).only(DELIVER);

const WORD = 4;
/**
 * En `DllBattle`, lo que la cuenta de una captura pregunta a la partida de esa consola, con qué instrucción (`call`) lo llama: cuántas
 * especies tiene, si tiene la de ese salvaje, qué Poder O lleva puesto y qué momento del día es. Solo se usan para eso.
 */
export const ROLL = {
  caught: { print: fingerprint('e3a01000 eb...... e3500f96 83a00a01'), call: 1 },
  had: { print: fingerprint('e1d310bc e3a02000 eb...... e3500000 e320f000'), call: 2 },
  power: { print: fingerprint('eeb70bc0 eb...... eeb40aea eef1fa10'), call: 1 },
  hour: { print: fingerprint('e2804004 e3a00001 eb...... e5d41007'), call: 2 },
};
export type RollQuestion = keyof typeof ROLL;

/** Dónde está la dirección de cada una, para que contesten las nuestras, o null si no es el que se conoce. */
export function rollLinks(battle: MemoryView): Record<RollQuestion, number> | null {
  const finder = new ArmFinder(battle);
  const found = Object.entries(ROLL).map(([name, { print, call }]) => {
    const site = finder.only(print);
    return [name, site === null ? null : finder.linkAt(site + call * WORD)] as const;
  });
  return found.every(([, link]) => link !== null) ? (Object.fromEntries(found) as Record<RollQuestion, number>) : null;
}

const word = (value: number) => new Uint8Array(Uint32Array.of(value >>> 0).buffer);
/**
 * Contra un entrenador solo, en `DllBattle`: el cuarto sitio del campo es de quien lleva el segundo, y no de un cuarto
 * participante. Quien decide el combate, además, crea a ese rival para mover los dos y no crea a ningún otro.
 */
export const ONE_FOE = {
  seats: { print: fingerprint('........ e5c417ee e5c437ef e5d0104a'), at: 0, ours: [0xe3a03001] }, // mov r3, #1
  /** De qué puesto es quien se crea en el segundo sitio, y cuántos mueve. */
  mover: { print: fingerprint('........ ........ e1a01008 e1a00004 eb...... e3500000 e5941000'), at: 0, ours: [0xe3a08002, 0xe3a0a002] },
  /** Salta lo de crear al otro. */
  other: { print: fingerprint('e1a0300a e3a02001 eb...... ........ e3a00d31'), at: 3 * WORD, ours: [0xea000017] },
  moves: { print: fingerprint('e5d91048 e5960000 ........ e1a02008'), at: 2 * WORD, ours: [0xe1a0300b] },
};

/** Esos cambios, para un `DllBattle` cargado, o null si no es el que se conoce. */
export function oneFoePieces(battle: MemoryView, decides: boolean): MemoryPiece[] | null {
  const finder = new ArmFinder(battle);
  const changes = decides ? Object.values(ONE_FOE) : [ONE_FOE.seats];
  const found = changes.map(({ print, at, ours }) => {
    const address = finder.only(print);
    return address === null ? null : { address: address + at, bytes: Uint8Array.from(ours.flatMap((w) => [...word(w)])) };
  });
  return found.every((piece) => piece !== null) ? found : null;
}

/**
 * En `DllBattle`, lo que hay que cambiar para que un combate entre jugadores calcule la experiencia: que siga aunque enfrente no haya
 * salvajes ni un entrenador; y en el puesto 1, a quiénes reparte. El juego lo hace por los que caen del segundo bando (del 12 en
 * adelante), que en ese puesto son los suyos.
 */
export const VERSUS_EXP = {
  foe: { print: fingerprint('e3520000 13520001 05d120b3 03520000 1a......'), at: 4 * WORD },
  side: { print: fingerprint('e5d07019 e357000c 3a...... e5949008'), at: 2 * WORD },
};
const NOP = 0xe320_f000;
/** De `blo` a `bhs`: la condición va en los cuatro bits de arriba. */
const OTHER_SIDE = 0x1000_0000;

/** Esos cambios, para un `DllBattle` cargado, o null si no es el que se conoce. */
export function versusExpPieces(battle: MemoryView, side: 0 | 1): MemoryPiece[] | null {
  const finder = new ArmFinder(battle);
  const [foe, mine] = [finder.only(VERSUS_EXP.foe.print), finder.only(VERSUS_EXP.side.print)];
  if (foe === null || mine === null) return null;
  const pieces = [{ address: foe + VERSUS_EXP.foe.at, bytes: word(NOP) }];
  const less = mine + VERSUS_EXP.side.at;
  return side === 0 ? pieces : [...pieces, { address: less, bytes: word(battle.u32(less)! - OTHER_SIDE) }];
}
