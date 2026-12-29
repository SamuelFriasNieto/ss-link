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
import { type BossTables, nameBosses, numbersIn } from '@ss-link/family-pokemon';
import type { Texts } from '../texts';
import type { BossTable } from './bosses';

export interface StoryTables extends BossTables {
  /** Hubo versiones de la app que dejaron objetos fuera de su bolsillo en las partidas de este programa: hay que recolocarlos. */
  repairBag?: true;
}

const stories = new Map<string, Omit<StoryTables, 'bosses'> & { bosses: readonly BossTable[] }>([
  [hgssData.storyId, { bosses: hgss.BOSSES, trainers: numbersIn(hgss.RANGES), repairBag: true }],
  [ptData.storyId, { bosses: pt.BOSSES, trainers: numbersIn(ptTrainers.RANGES) }],
  [dpData.storyId, { bosses: dp.BOSSES, trainers: numbersIn(dpTrainers.RANGES) }],
]);

/** Las tablas de la historia de ese programa, con los nombres en el idioma de `texts`, o null si aún no se han hecho. */
export function storyTables({ storyId }: Pick<Program, 'storyId'>, texts: Pick<Texts, 'story'>): StoryTables | null {
  const story = stories.get(storyId);
  return story ? { ...story, bosses: nameBosses(story.bosses, texts.story) } : null;
}
