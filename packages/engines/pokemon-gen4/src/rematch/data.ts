// Lo que hace falta de cada programa para la revancha (ADR 0071): los números de orden de sus guiones y sus líderes.
import type { Program } from '../game';
import dpData from '../games/dp/game.json';
import { REMATCH as dp } from '../games/dp/rematch';
import hgssData from '../games/hgss/game.json';
import { REMATCH as hgss } from '../games/hgss/rematch';
import ptData from '../games/pt/game.json';
import { REMATCH as pt } from '../games/pt/rematch';

/** Un líder: el mapa y el número del guion al que se habla, su entrenador, y la medalla (desde 0) que dice que está vencido. */
export type Leader = readonly [map: number, script: number, trainer: number, badge: number];

export interface RematchData {
  /** Dónde empiezan, en el entorno del guion, sus variables especiales (la 0x8000). */
  vars: number;
  /** Los números de orden que cambian de un programa a otro. Los nombres, los de pret. */
  ops: {
    setVar: number;
    subVar: number;
    waitButton: number;
    openMsg: number;
    closeMsg: number;
    encounterMusic: number;
    trainerMsgParams: number;
    trainerMessage: number;
    trainerIsDouble: number;
    partyCheckForDouble: number;
    trainerBattle: number;
    checkBattleWon: number;
    whiteOut: number;
  };
  /** Los bytes que `trainerBattle` lleva detrás de los dos entrenadores. */
  battleEnd: readonly number[];
  /** Lo que el guion de los corrientes hace justo antes del combate, si hace algo. */
  beforeBattle: readonly number[];
  leaders: readonly Leader[];
}

const tables = new Map<string, RematchData>([
  [hgssData.storyId, hgss],
  [ptData.storyId, pt],
  [dpData.storyId, dp],
]);

/** Los de ese programa, o null si aún no se han averiguado. */
export const rematchData = ({ storyId }: Pick<Program, 'storyId'>): RematchData | null => tables.get(storyId) ?? null;
