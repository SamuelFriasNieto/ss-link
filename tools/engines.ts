// Las ayudas de prueba de cada motor (ADR 0003), según el que reconoce la ROM. Es el único sitio de `tools/` que nombra
// un motor: una herramienta pide lo que usa y, si ese motor no lo tiene, dice por qué no puede con ese juego.
import type { EngineMatch } from '@ss-link/core';
import * as gen4 from '@ss-link/engine-pokemon-gen4/testing';
import * as gen5 from '@ss-link/engine-pokemon-gen5/testing';
import * as gen6 from '@ss-link/engine-pokemon-gen6/testing';

export type { TestData, TestOrder, TradeTest } from '@ss-link/engine-pokemon-gen4/testing';
/** Solo de Esmeralda: para `emerald`. */
export {
  battleChangesEmerald,
  bossesEmerald,
  compareEmeraldSaves,
  emeraldBattle,
  emeraldCatch,
  type EmeraldFoe,
  emeraldFriends,
  type EmeraldMoment,
  emeraldMount,
  emeraldPlay,
  emeraldTables,
  emeraldText,
  emeraldWild,
  findFoeEmerald,
  progressEmerald,
  rematchEmerald,
  savedMapEmerald,
  setEmeraldTeam,
  replaceEmeraldTrainer,
  swapEmeraldTrainer,
  waitRematchEmerald,
  warpEmerald,
} from '@ss-link/engine-pokemon-gen3/testing';
/** Solo de X e Y: para `n3ds`, `saves` y el mapa de `overworld`, que no sirven para otro motor. */
export {
  allowMegaXY,
  bossesOf,
  bossesXY,
  bringXY,
  callRematchXY,
  changesIn,
  lendXY,
  brokenStreet,
  challengeXY,
  compareSaves,
  duoReadyXY,
  editTeamXY,
  expShareItemXY,
  fillTeamXY,
  firstItemXY,
  friendsInXY,
  outfitRoomXY,
  moneyXY,
  type Moment,
  onlyHordesXY,
  programInXY,
  progressXY,
  rematchXY,
  repelStepsXY,
  savedOnStreet,
  type SaveChange,
  scenesXY,
  trashLists,
  trainerIdXY,
  weakenFoesXY,
} from '@ss-link/engine-pokemon-gen6/testing';

/** Lo que una herramienta no puede probar en un juego. No es un fallo. */
export class UnavailableTest extends Error {}

/** El motor de la 4.ª generación da la forma. Otro las trae todas, o dice por qué falta la que no tiene. */
type Helpers = typeof gen4;
interface Absent {
  ausente: string;
}
type Kit = { [K in keyof Helpers]: Helpers[K] | Absent };

const KITS: Record<string, Kit | undefined> = {
  'pokemon-gen4': gen4,
  'pokemon-gen5': gen5,
  'pokemon-gen6': gen6,
};

/** Una ayuda del motor de este juego, o por qué no la tiene. */
export function helper<K extends keyof Helpers>(match: EngineMatch, name: K): Helpers[K] | Absent {
  const kit = KITS[match.engineId] as Record<string, unknown> | undefined;
  return kit ? (kit[name] as Helpers[K] | Absent) : { ausente: `el motor ${match.engineId} no tiene ayudas de prueba` };
}

/** Las que usa una herramienta. Si falta alguna, `UnavailableTest` con su motivo. */
export function testing<K extends keyof Helpers>(match: EngineMatch, ...names: K[]): Pick<Helpers, K> {
  return Object.fromEntries(
    names.map((name) => {
      const found = helper(match, name);
      if (typeof found === 'object' && 'ausente' in found) throw new UnavailableTest(found.ausente);
      return [name, found];
    }),
  ) as Pick<Helpers, K>;
}
