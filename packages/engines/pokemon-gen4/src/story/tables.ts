// Las tablas de la historia de cada programa: sus jefes y sus entrenadores corrientes (ADR 0030, 0033 y 0053).
import type { Program } from '../game';
import dpData from '../games/dp/game.json';
import hgssData from '../games/hgss/game.json';
import ptData from '../games/pt/game.json';
import * as dp from '../games/dp/bosses';
import * as dpTrainers from '../games/dp/trainers';
import * as pt from '../games/pt/bosses';
import * as ptTrainers from '../games/pt/trainers';
import * as hgss from '../tables';
import type { Boss } from './bosses';

export interface StoryTables {
  /** En el orden de la historia, que es en el que se dan. */
  bosses: readonly Boss[];
  trainers: ReadonlySet<number>;
  /** Hubo versiones de la app que dejaron objetos fuera de su bolsillo en las partidas de este programa: hay que recolocarlos. */
  repairBag?: true;
}

const numbers = (ranges: readonly (readonly [number, number])[]): ReadonlySet<number> =>
  new Set(ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));

const stories = new Map<string, StoryTables>([
  [hgssData.storyId, { bosses: hgss.BOSSES, trainers: numbers(hgss.RANGES), repairBag: true }],
  [ptData.storyId, { bosses: pt.BOSSES, trainers: numbers(ptTrainers.RANGES) }],
  [dpData.storyId, { bosses: dp.BOSSES, trainers: numbers(dpTrainers.RANGES) }],
]);

/** Las tablas de la historia de ese programa, o null si aún no se han hecho. */
export const storyTables = ({ storyId }: Pick<Program, 'storyId'>): StoryTables | null => stories.get(storyId) ?? null;
