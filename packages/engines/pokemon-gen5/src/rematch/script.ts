// El guion que pregunta si se vuelve a combatir (ADR 0071), con las órdenes de los guiones de Blanco y Negro. Es como el de
// la 4.ª generación: datos que lee el intérprete del juego, no código. Va en la memoria libre y espera a la app.
import { ScriptOrders, WHEN } from '@ss-link/family-pokemon';

/** Sus números. Los nombres de las órdenes, los de github.com/Project-Holon/eidos (`tools/scene_cmds.tsv`). */
export const ORDERS = {
  end: 2,
  wait: 3,
  back: 5,
  compare: 25,
  goTo: 30,
  goToIf: 31,
  subVar: 39,
  setVar: 40,
  popMusic: 47,
  release: 48,
  waitButton: 50,
  closeMsg: 62,
  trainerBattle: 133,
  trainerMessage: 135,
  trainerMessages: 136,
  battleKind: 138,
  encounterMusic: 139,
  whiteOut: 140,
  battleWon: 141,
  fadeIn: 142,
  partyCount: 259,
};
export type Orders = Readonly<typeof ORDERS>;
/**
 * Las que no llevan el mismo número en todos los idiomas: al japonés le faltan cuatro órdenes que van antes. Las de abajo
 * (hasta la 77) son iguales.
 */
const SHIFTED = [
  'trainerBattle',
  'trainerMessage',
  'trainerMessages',
  'battleKind',
  'encounterMusic',
  'whiteOut',
  'battleWon',
  'fadeIn',
  'partyCount',
] as const;

const SPECIAL = 0x8000;
/** Variables del guion que ninguno de entrenadores usa: las vueltas que quedan, lo que ha contestado la app y cuentas nuestras. */
export const VARS = { left: 0x28, answer: 0x29, scratch: 0x2a };
/** Las de una frase, como el guion de los corrientes; en la última, quién la dice, que ya lo ha dejado él puesto. */
const [BEFORE, WINNING, AFTER, SPEAKER] = [0x8021, 0x8022, 0x8023, 0x8011];
/** Vueltas que espera sin noticias de la app. Cada una dura unos seis fotogramas: algo más de un segundo en total. */
export const PATIENCE = 12;
export const ANSWER = { yes: 1, no: 2 };
/** `partyCount`: los que pueden luchar. */
const ABLE = 2;
/** `battleKind`. Los otros, el triple y el rotatorio, piden tres Pokémon. */
const KIND = { single: 0, double: 1 };

/**
 * Los números de esta ROM, sacados del guion común de los entrenadores: ahí están la orden que carga las tres frases de uno y
 * la que dice una. Null si no se corren las dos lo mismo, siempre: con otro número, el juego ejecutaría otra cosa.
 */
export function ordersIn(file: Uint8Array): Orders | null {
  const u16 = (at: number) => file[at] | (file[at + 1] << 8);
  const found = new Set<number>();
  // De byte en byte: hay órdenes de tamaño impar.
  for (let at = 0; at + 16 <= file.length; at++) {
    if (u16(at + 2) !== BEFORE || u16(at + 4) !== WINNING || u16(at + 6) !== AFTER || u16(at + 14) !== SPEAKER) continue;
    const by = u16(at) - ORDERS.trainerMessages;
    if (u16(at + 8) - ORDERS.trainerMessage !== by) return null;
    found.add(by);
  }
  const [by] = found;
  return found.size === 1 ? { ...ORDERS, ...Object.fromEntries(SHIFTED.map((name) => [name, ORDERS[name] + by])) } : null;
}

export interface AskScript {
  bytes: Uint8Array;
  /** Mientras el intérprete está entre estas dos direcciones, espera la respuesta. */
  asking: { from: number; to: number };
}

/** `close`: dónde está el «cerrar ventana» del guion del juego, con el «esperar botón» justo delante. */
export function askScript(orders: Orders, base: number, close: number, { trainer, leader }: { trainer: number; leader: boolean }): AskScript {
  const [left, answer, scratch] = [SPECIAL + VARS.left, SPECIAL + VARS.answer, SPECIAL + VARS.scratch];
  const o = new ScriptOrders(base, orders);
  const compare = (variable: number, value: number) => o.add(orders.compare, variable, value);
  if (!leader) {
    // Sin Pokémon para ese tipo de combate no se puede: el juego lo mira igual.
    o.add(orders.battleKind, trainer, scratch);
    compare(scratch, KIND.single).goToIf(WHEN.equal, 'ask');
    compare(scratch, KIND.double).goToIf(WHEN.equal, 'double');
    o.add(orders.partyCount, scratch, ABLE);
    compare(scratch, 3).goToIf(WHEN.less, close).goTo('ask');
    o.label('double').add(orders.partyCount, scratch, ABLE);
    compare(scratch, 2).goToIf(WHEN.less, close);
  }
  o.label('ask').add(orders.setVar, left, PATIENCE, orders.setVar, answer, 0);
  o.label('loop').add(orders.wait, 1);
  compare(answer, 0).goToIf(WHEN.notEqual, 'answered');
  o.add(orders.subVar, left, 1);
  compare(left, 0).goToIf(WHEN.notEqual, 'loop');
  o.goTo(close - 2); // sin la app, la frase se queda como en el juego
  o.label('answered');
  compare(answer, ANSWER.yes).goToIf(WHEN.notEqual, close);
  o.add(orders.closeMsg);
  if (!leader)
    o.add(orders.encounterMusic, trainer, orders.trainerMessages, BEFORE, WINNING, AFTER, orders.trainerMessage, trainer, BEFORE, SPEAKER, orders.closeMsg);
  o.add(orders.trainerBattle, trainer, 0, 0, orders.battleWon, scratch);
  compare(scratch, 1).goToIf(WHEN.notEqual, 'lost');
  // Ganado, no se pasa por la victoria del juego, que daría otra vez la medalla.
  o.add(orders.fadeIn).goTo(close + 2);
  o.label('lost')
    .add(orders.whiteOut)
    .goTo(close + 2);
  return { bytes: o.build(), asking: { from: o.at('loop'), to: o.at('answered') } };
}
