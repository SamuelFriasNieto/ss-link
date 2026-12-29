// El guion que pregunta si se vuelve a combatir (ADR 0071), con las órdenes de los guiones de Blanco y Negro. Es como el de
// la 4.ª generación: datos que lee el intérprete del juego, no código. Va en la memoria libre y espera a la app.
import { ScriptOrders, WHEN } from '@ss-link/family-pokemon';

/** Sus números. Los nombres de las órdenes, los de github.com/Project-Holon/eidos (`tools/scene_cmds.tsv`). */
export const ORDERS = {
  end: 2, wait: 3, back: 5, compare: 25, goTo: 30, goToIf: 31, subVar: 39, setVar: 40, popMusic: 47, release: 48, waitButton: 50, closeMsg: 62,
  trainerBattle: 133, trainerMessage: 135, trainerMessages: 136, battleKind: 138, encounterMusic: 139, whiteOut: 140, battleWon: 141, fadeIn: 142,
  partyCount: 259,
};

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

export interface AskScript {
  bytes: Uint8Array;
  /** Mientras el intérprete está entre estas dos direcciones, espera la respuesta. */
  asking: { from: number; to: number };
}

/** `close`: dónde está el «cerrar ventana» del guion del juego, con el «esperar botón» justo delante. */
export function askScript(base: number, close: number, { trainer, leader }: { trainer: number; leader: boolean }): AskScript {
  const [left, answer, scratch] = [SPECIAL + VARS.left, SPECIAL + VARS.answer, SPECIAL + VARS.scratch];
  const o = new ScriptOrders(base, ORDERS);
  const compare = (variable: number, value: number) => o.add(ORDERS.compare, variable, value);
  if (!leader) {
    // Sin Pokémon para ese tipo de combate no se puede: el juego lo mira igual.
    o.add(ORDERS.battleKind, trainer, scratch);
    compare(scratch, KIND.single).goToIf(WHEN.equal, 'ask');
    compare(scratch, KIND.double).goToIf(WHEN.equal, 'double');
    o.add(ORDERS.partyCount, scratch, ABLE);
    compare(scratch, 3).goToIf(WHEN.less, close).goTo('ask');
    o.label('double').add(ORDERS.partyCount, scratch, ABLE);
    compare(scratch, 2).goToIf(WHEN.less, close);
  }
  o.label('ask').add(ORDERS.setVar, left, PATIENCE, ORDERS.setVar, answer, 0);
  o.label('loop').add(ORDERS.wait, 1);
  compare(answer, 0).goToIf(WHEN.notEqual, 'answered');
  o.add(ORDERS.subVar, left, 1);
  compare(left, 0).goToIf(WHEN.notEqual, 'loop');
  o.goTo(close - 2); // sin la app, la frase se queda como en el juego
  o.label('answered');
  compare(answer, ANSWER.yes).goToIf(WHEN.notEqual, close);
  o.add(ORDERS.closeMsg);
  if (!leader) o.add(ORDERS.encounterMusic, trainer, ORDERS.trainerMessages, BEFORE, WINNING, AFTER, ORDERS.trainerMessage, trainer, BEFORE, SPEAKER, ORDERS.closeMsg);
  o.add(ORDERS.trainerBattle, trainer, 0, 0, ORDERS.battleWon, scratch);
  compare(scratch, 1).goToIf(WHEN.notEqual, 'lost');
  // Ganado, no se pasa por la victoria del juego, que daría otra vez la medalla.
  o.add(ORDERS.fadeIn).goTo(close + 2);
  o.label('lost').add(ORDERS.whiteOut).goTo(close + 2);
  return { bytes: o.build(), asking: { from: o.at('loop'), to: o.at('answered') } };
}
