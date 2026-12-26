// Las funciones del juego que hacen falta para un combate en pareja (ADR 0038), por su huella. Se buscan en la ROM: el código
// principal, el trozo de los eventos del mapa y el del combate. Los nombres son nuestros: no hay símbolos de este juego.
import { MemoryView } from '@ss-link/core';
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
  /** `(Pokémon, dato, 0)`. */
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
/** Del bucle principal a la llamada que atiende la conexión. */
const NET_CALL = 0x0a;

/** `(juego, mapa, regla, acompañante, entrenador, entrenador, marcas)`: el evento de un combate de entrenador. */
export const TRAINER_EVENT = 'b5f8 b088 9203 1c0d';
/** De ahí a la constante con la función del evento. */
const EVENT_FUNC = 0xb0;

export const BATTLE = {
  /** La función que da la experiencia de un rival caído, y la llamada que la usa. */
  giveExp: 'b570 1c0c 1c05 1c20 .... .... .... .... 2801 d114',
  giveExpCall: '1c28 1c39 .... .... 2800 d001 2001 9001 0622 19a8',
  /** Quien atiende la primera orden de la conexión del combate. La tabla de todas empieza por ella. */
  firstOrder: 'b478 .... 0043 680d .... 186e 1c74 5ce1 2900 d129',
} as const;
/** En `giveExp`, las llamadas que se repiten para los dos jugadores. */
const GAIN_CALLS = { idOfMon: 0x08, sideOf: 0x0c, teamOf: 0x1e, count: 0x2e } as const;

export type Fixed = Exclude<keyof typeof FIXED, 'loop'>;
export interface DuoCode extends Record<Fixed, number>, Record<keyof typeof GAIN_CALLS, number> {
  /** La llamada del bucle principal que se cambia, y a quién llama. */
  netCall: { at: number; to: number };
  trainerEvent: number;
  /** Dónde está la función de un evento de combate, y cuál es. */
  event: { at: number; func: number };
  /** Dónde se da la experiencia. */
  giveExp: { at: number; to: number };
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
  const func = literal + 4 <= events.base + events.code.length ? new DataView(events.code.buffer, events.code.byteOffset).getUint32(literal - events.base, true) : 0;
  const gains = Object.entries(GAIN_CALLS).map(([name, at]) => [name, fight.callAt(giveExp + at)] as const);
  const [orders, battleNet] = [wordAt(battle, first | 1), fight.pointerAt(first + 2)];
  if (netMain === null || !inRam(func) || !(func & 1) || gains.some(([, at]) => at === null) || fight.callAt(call + 4) !== giveExp || orders === null || battleNet === null) return null;
  return {
    ...(Object.fromEntries([...plain, ...gains]) as Record<Fixed | keyof typeof GAIN_CALLS, number>),
    netCall: { at: loopAt + NET_CALL, to: netMain },
    trainerEvent,
    event: { at: literal, func },
    giveExp: { at: call + 4, to: giveExp },
    orders,
    battleNet,
  };
}
