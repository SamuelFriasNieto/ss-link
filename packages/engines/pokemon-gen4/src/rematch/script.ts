// El guion que pregunta si se vuelve a combatir (ADR 0071). Son órdenes del propio juego, que su intérprete lee de la
// memoria como datos: no es código, así que basta con escribirlo. Va en la memoria libre y espera a que la app conteste.
import { ScriptOrders, WHEN } from '@ss-link/family-pokemon';
import type { RematchData } from './data';

/** Las órdenes que no cambian de un programa a otro. */
export const COMMON = { end: 0x02, wait: 0x03, compare: 0x11, goTo: 0x16, goToIf: 0x1c, releaseAll: 0x61 };

const SPECIAL = 0x8000;
/** De las variables especiales, las que ningún guion de entrenador usa: cuántas vueltas quedan y lo que ha contestado la app. */
export const VARS = { left: 8, answer: 9, wait: 10 };
const RESULT = SPECIAL + 12;
/** Vueltas que espera sin noticias de la app: una por fotograma. */
export const PATIENCE = 60;
export const ANSWER = { yes: 1, no: 2 };

export interface AskScript {
  bytes: Uint8Array;
  /** Mientras el intérprete está entre estas dos direcciones, espera la respuesta. */
  asking: { from: number; to: number };
}

/** `close`: dónde está el «cerrar ventana» del guion del juego, con el «esperar botón» justo delante. */
export function askScript(
  { ops, battleEnd, beforeBattle }: RematchData,
  base: number,
  close: number,
  { trainer, leader }: { trainer: number; leader: boolean },
): AskScript {
  const V = (n: number) => SPECIAL + n;
  const compare = (variable: number, value: number) => o.add(COMMON.compare, variable, value);
  const waitButton = close - 2;
  const o = new ScriptOrders(base, COMMON);
  if (!leader) {
    // Un combate doble con un solo Pokémon no se puede: el juego lo mira igual.
    o.add(ops.trainerIsDouble, RESULT);
    compare(RESULT, 1).goToIf(WHEN.notEqual, 'ask');
    o.add(ops.partyCheckForDouble, RESULT);
    compare(RESULT, 0).goToIf(WHEN.equal, close);
  }
  o.label('ask').add(ops.setVar, V(VARS.left), PATIENCE, ops.setVar, V(VARS.answer), 0);
  o.label('loop').add(COMMON.wait, 1, V(VARS.wait));
  compare(V(VARS.answer), 0).goToIf(WHEN.notEqual, 'answered');
  o.add(ops.subVar, V(VARS.left), 1);
  compare(V(VARS.left), 0).goToIf(WHEN.notEqual, 'loop');
  o.goTo(waitButton); // sin la app, la frase se queda como en el juego
  o.label('answered');
  compare(V(VARS.answer), ANSWER.yes).goToIf(WHEN.notEqual, close);
  o.add(ops.closeMsg);
  if (!leader) {
    o.add(ops.encounterMusic, trainer, ops.openMsg, ops.trainerMsgParams, V(0), V(1), V(2), ops.trainerMessage, trainer, V(0), ops.closeMsg);
    o.add(...beforeBattle);
  }
  o.add(ops.trainerBattle, trainer, 0).raw(battleEnd);
  o.add(ops.checkBattleWon, RESULT);
  // Ganado, no se pasa por la victoria del juego, que daría otra vez la medalla o apuntaría el teléfono.
  compare(RESULT, 0).goToIf(WHEN.notEqual, close + 2);
  o.add(ops.whiteOut, COMMON.releaseAll, COMMON.end);
  return { bytes: o.build(), asking: { from: o.at('loop'), to: o.at('answered') } };
}
