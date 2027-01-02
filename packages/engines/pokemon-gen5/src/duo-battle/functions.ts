// Las funciones del juego que hacen falta para un combate en pareja (ADR 0038), por su huella. Se buscan en la ROM: el código
// principal, el trozo de los eventos del mapa y el del combate. Los nombres son nuestros: no hay símbolos de este juego.
import { type MemoryPiece, MemoryView } from '@ss-link/core';
import { CodeFinder, fingerprint, inRam, type Overlay } from '@ss-link/system-nds';

/** Del código principal. Las cuatro primeras, las de la conexión, están en ARM. */
export const FIXED = {
  /** `(conexión, orden, tamaño, datos)`: a todos. */
  send: '40f0 e92d d00c e24d 7000 e1a0 6001 e1a0 5002 e1a0 4003 e1a0 .... .... 0007 e1a0 .... .... 1004 e1a0',
  /** `(conexión, a quién, orden, tamaño, datos)`. */
  sendTo: '41f8 e92d d00c e24d 6000 e1a0',
  /** Quién soy: 0 o 1. */
  idOf: '4038 e92d 5000 e1a0 .... .... 40ff e3a0',
  /** Cuántas consolas hay conectadas. */
  connected: '4038 e92d .... .... 0000 e350 5000 e3a0',
  /** El bucle principal: su tercera llamada es la que atiende la conexión. */
  loop: `b508 ${'.... '.repeat(14)}bd08 b508 .... .... 2800`,
  /** `(Pokémon, dato, 0)`. Y, detrás, `(Pokémon, dato, valor)`: cambia uno. */
  getMon: 'b570 1c05 1c0c 1c16 .... .... 1c28 1c21 1c32 .... .... 1c04 1c28 .... .... 1c20 bd70 0000 b570 1c05',
  /** `(Pokémon)`: su nivel y sus estadísticas, según su experiencia. */
  calcStats: 'b538 1c05 .... .... 1c04 1c28 .... .... 1c02 1c28',
  /** `(especie, forma, nivel)`: la experiencia de ese nivel. */
  levelExp: 'b510 1c14 2217 .... .... 1c21',
  /** `(Pokémon, &índice, montón)`: aprende el siguiente movimiento de su nivel. */
  levelMove: 'b5f8 b08a 9001 483c',
  /** `(Pokémon, movimiento, hueco)`. */
  setMove: 'b5f8 1c17 1c0d 1c39',
  /** `(Pokémon, especie, nivel, 0, -1, IV, PID, 0)`: uno nuevo, con los movimientos de su nivel. */
  createMon: 'b570 b086 1c0e 990a',
  /** `(Pokémon)`: los movimientos de su nivel, en lugar de los que tenga. */
  initMoves: 'b5f8 b086 1c06 .... .... 9001',
  /** `(montón)`: una preparación nueva. Y, detrás, `(preparación)`: la libera con todo lo suyo. */
  createSetup: 'b518 b081 2131 9100 4b05 21f0 2200 .... .... 1c04 .... .... 1c20 b001 bd18 46c0 .... .... b510 1c04 .... .... 1c20 .... .... bd10',
  /** `(preparación)`: la vacía. */
  emptySetup: 'b570 1c06 2400 00a0 1835 6a68',
  /** `(preparación, datos, conexión, 1, puesto, entrenador, entrenador, montón)`: dos consolas contra dos entrenadores. */
  fillDuo: 'b5f8 b084 9200 9301',
  /** `(preparación, montón)`: dónde apunta el combate lo que pasa. */
  recorder: 'b518 b081 1c04 3094',
  /** `(preparación, datos, puesto, &equipo, entrenador, montón)`: carga un entrenador. */
  loadTrainer: 'b5f8 1c04 9807 1c1d',
  /** `(juego, evento)`: lo pone en marcha. */
  startEvent: '6181 4770 6a00 4770',
} as const;
/** De `getMon` a la que cambia un dato. */
export const SET_MON = 0x24;
/** De `createSetup` a la que la libera. */
const FREE_SETUP = 0x24;
/** Del bucle principal a la llamada que atiende la conexión. */
const NET_CALL = 0x0a;

/** `(juego, mapa, regla, acompañante, entrenador, entrenador, marcas)`: el evento de un combate de entrenador. */
export const TRAINER_EVENT = 'b5f8 b088 9203 1c0d';
/** De ahí a la constante con la función del evento. */
const EVENT_FUNC = 0xb0;
/** `(juego, mapa, preparación, 0 andando | 1 de guion, entrada)`: el evento de un salvaje, que abre dentro el del combate. */
export const WILD_EVENT = 'b5f8 1c14 1c0f 1c1e 4a10 1c05 2100 2310';
const WILD_FUNC = 0x4c;
/** `(juego, mapa, preparación, 0)`: el evento de un combate con la preparación ya hecha, que al perder vuelve al mapa. */
export const VERSUS_EVENT = 'b5f8 1c17 1c0e 4a0e 1c05 2100 2328 .... .... 9000 .... .... 1c29 1c3a 1c04 .... .... 2000 6160 2001 61a0 6220 2009';
/**
 * En `fillDuo`, su llamada a la que llena cualquier combate entre consolas: `(preparación, datos, regla, 0 cada uno a solas,
 * conexión, 1, puesto, montón)`. Es la de los combates entre dos jugadores.
 */
const FILL_VERSUS = 0x1c;

export const BATTLE = {
  /** La función que da la experiencia de un rival caído, y la llamada que la usa. */
  giveExp: 'b570 1c0c 1c05 1c20 .... .... .... .... 2801 d114',
  giveExpCall: '1c28 1c39 .... .... 2800 d001 2001 9001 0622 19a8',
  /** Donde se gasta una Ball: `(combate, puesto, objeto)`. */
  thrown: '2800 d004 6868 990d 1c22 .... .... b011 2000 bdf0',
  /** Donde se apunta a quién se captura: `(combate, su puesto)`. */
  caught: '6c60 .... .... 1c01 68e0 .... .... 490c 1c20',
  /** Donde se guarda el equipo de enfrente al acabar: `(combate, puesto propio, 0)`, y contesta el puesto. */
  foe: '2800 d117 494c 1c28 5c69 2200 .... .... 0600 261b 0e04 0136',
  /** Donde el combate mira si se da experiencia, que por conexión no; y si es contra un entrenador, que da la mitad más. */
  expAllowed: 'b5f0 b083 1c05 2000 9001 6868 .... .... 2800 d053',
  trainerBonus: '6840 .... .... 2801 d106 9908 200f 4348',
  /** Donde, contra dos entrenadores, se crea el participante que lleva al primero, para mover un solo puesto. */
  foeMaker: '2001 9000 9701 9002 9808 1c32 9003 980e 9504 387e',
  /** Quien atiende la primera orden de la conexión del combate. La tabla de todas empieza por ella. */
  firstOrder: 'b478 .... 0043 680d .... 186e 1c74 5ce1 2900 d129',
} as const;
/** De cada huella de una captura a la llamada que se cambia. */
const CATCH_CALLS = { thrown: 0x0a, caught: 0x0a, foe: 0x0c } as const;
/** De `foeMaker` a la llamada que lo crea y a donde quien decide apunta cuántos puestos lleva. */
const FOE_MAKER = { create: 0x2c, seats: 0x3c } as const;
/** De cada huella de la experiencia a su pregunta. */
const EXP_CHECKS = { allowed: 0x0c, trainer: 0x02 } as const;
/** De la que gasta lo que usa un jugador, si es el de esa consola, a su llamada a quitarlo de la bolsa. */
const REMOVE_CALL = 0x22;
/** En `giveExp`, las llamadas que se repiten para los dos jugadores. */
const GAIN_CALLS = { idOfMon: 0x08, sideOf: 0x0c, teamOf: 0x1e, count: 0x2e } as const;

export type Fixed = Exclude<keyof typeof FIXED, 'loop'>;
/** Una llamada del juego que se cambia, y a quién llama. */
export interface CallSite {
  at: number;
  to: number;
}
export interface DuoCode extends Record<Fixed, number>, Record<keyof typeof GAIN_CALLS, number> {
  /** La llamada del bucle principal que se cambia, y a quién llama. */
  netCall: CallSite;
  trainerEvent: number;
  /** Dónde está la función de un evento de combate, y cuál es. */
  event: { at: number; func: number };
  /** Dónde se da la experiencia. */
  giveExp: CallSite;
  setMon: number;
  freeSetup: number;
  /** El evento de un salvaje, dónde está su función y cuál es. */
  wildEvent: number;
  wild: { at: number; func: number };
  /** Lo que se cambia para que cada uno pueda capturar. */
  catches: Record<keyof typeof CATCH_CALLS, CallSite>;
  /** Los combates entre dos jugadores: quien llena la preparación, su evento y las dos preguntas de la experiencia. */
  fillVersus: number;
  versusEvent: number;
  expChecks: Record<keyof typeof EXP_CHECKS, number>;
  /** El participante que lleva al primer rival: la llamada que lo crea, y dónde se apunta cuántos puestos mueve. */
  foeMaker: CallSite & { seats: number };
  /** `(bolsa, objeto, cuántos, montón)`: los quita de la bolsa. */
  removeItem: number;
  /** La tabla de las órdenes del combate por conexión, y el puntero a lo suyo, nulo hasta que puede recibirlas. */
  orders: number;
  battleNet: number;
}

const finderOf = ({ base, code }: Overlay) => new CodeFinder(new MemoryView({ name: 'code', base, size: code.length }, code));

function wordAt({ base, code }: Overlay, value: number): number | null {
  const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
  let found: number | null = null;
  for (let i = 0; i + 4 <= code.length; i += 4) {
    if (view.getUint32(i, true) !== value) continue;
    if (found !== null) return null;
    found = base + i;
  }
  return found;
}

/** Todas, o null si falta alguna o si hay más de una que podría ser. */
export function findDuoCode(fixed: Overlay, events: Overlay, battle: Overlay): DuoCode | null {
  const [main, map, fight] = [fixed, events, battle].map(finderOf);
  const only = (finder: CodeFinder, print: string) => finder.only(fingerprint(print.trim()));
  const { loop, ...prints } = FIXED;
  const plain = Object.entries(prints).map(([name, print]) => [name, only(main, print)] as const);
  const [loopAt, trainerEvent] = [only(main, loop), only(map, TRAINER_EVENT)];
  const [giveExp, call, first] = [only(fight, BATTLE.giveExp), only(fight, BATTLE.giveExpCall), only(fight, BATTLE.firstOrder)];
  if (plain.some(([, at]) => at === null) || loopAt === null || trainerEvent === null || giveExp === null || call === null || first === null) return null;
  const netMain = main.callAt(loopAt + NET_CALL);
  const literal = trainerEvent + EVENT_FUNC;
  const funcAt = (at: number) =>
    at + 4 <= events.base + events.code.length ? new DataView(events.code.buffer, events.code.byteOffset).getUint32(at - events.base, true) : 0;
  const func = funcAt(literal);
  const wildEvent = only(map, WILD_EVENT);
  const wildFunc = wildEvent === null ? 0 : funcAt(wildEvent + WILD_FUNC);
  const catches = (Object.keys(CATCH_CALLS) as (keyof typeof CATCH_CALLS)[]).map((name) => {
    const at = only(fight, BATTLE[name]);
    return [name, { at: (at ?? 0) + CATCH_CALLS[name], to: at === null ? null : fight.callAt(at + CATCH_CALLS[name]) }] as const;
  });
  const spend = catches[0][1].to;
  const removeItem = spend === null ? null : fight.callAt(spend + REMOVE_CALL);
  const gains = Object.entries(GAIN_CALLS).map(([name, at]) => [name, fight.callAt(giveExp + at)] as const);
  const [orders, battleNet] = [wordAt(battle, first | 1), fight.pointerAt(first + 2)];
  if (
    netMain === null ||
    !inRam(func) ||
    !(func & 1) ||
    gains.some(([, at]) => at === null) ||
    fight.callAt(call + 4) !== giveExp ||
    orders === null ||
    battleNet === null
  )
    return null;
  if (wildEvent === null || !inRam(wildFunc) || !(wildFunc & 1) || catches.some(([, { to }]) => to === null) || removeItem === null) return null;
  const [versusEvent, allowed, bonus] = [only(map, VERSUS_EVENT), only(fight, BATTLE.expAllowed), only(fight, BATTLE.trainerBonus)];
  const maker = only(fight, BATTLE.foeMaker);
  const createFoe = maker === null ? null : fight.callAt(maker + FOE_MAKER.create);
  if (maker === null || createFoe === null) return null;
  const fixedAt = Object.fromEntries(plain) as Record<Fixed, number>;
  const fillVersus = main.callAt(fixedAt.fillDuo + FILL_VERSUS);
  if (versusEvent === null || allowed === null || bonus === null || fillVersus === null) return null;
  return {
    ...(Object.fromEntries([...plain, ...gains]) as Record<Fixed | keyof typeof GAIN_CALLS, number>),
    netCall: { at: loopAt + NET_CALL, to: netMain },
    trainerEvent,
    event: { at: literal, func },
    giveExp: { at: call + 4, to: giveExp },
    setMon: fixedAt.getMon + SET_MON,
    freeSetup: fixedAt.createSetup + FREE_SETUP,
    wildEvent,
    wild: { at: wildEvent + WILD_FUNC, func: wildFunc },
    catches: Object.fromEntries(catches) as DuoCode['catches'],
    fillVersus,
    versusEvent,
    expChecks: { allowed: allowed + EXP_CHECKS.allowed, trainer: bonus + EXP_CHECKS.trainer },
    foeMaker: { at: maker + FOE_MAKER.create, to: createFoe, seats: maker + FOE_MAKER.seats },
    removeItem,
    orders,
    battleNet,
  };
}

/** Lo que tiene el juego en un sitio que se cambia. Los trozos se solapan: se sabe en cuál está por qué sitio es. */
export function originalIn(code: DuoCode, fixed: Overlay, events: Overlay, battle: Overlay): (piece: MemoryPiece) => MemoryPiece {
  const inBattle = [
    code.giveExp.at,
    ...Object.values(code.catches).map(({ at }) => at),
    ...Object.values(code.expChecks),
    code.foeMaker.at,
    code.foeMaker.seats,
  ];
  return ({ address, bytes }) => {
    const { base, code: raw } = inBattle.includes(address) ? battle : address === code.event.at || address === code.wild.at ? events : fixed;
    return { address, bytes: raw.slice(address - base, address - base + bytes.length) };
  };
}
