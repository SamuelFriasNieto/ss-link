// A quién se espera con cada número de medallas, y el nivel más alto de su equipo, en cada programa (ADR 0056).
import type { Leaders } from '@ss-link/family-pokemon';
import type { Program } from '../game';
import dpData from '../games/dp/game.json';
import * as dp from '../games/dp/leaders';
import hgssData from '../games/hgss/game.json';
import ptData from '../games/pt/game.json';
import * as pt from '../games/pt/leaders';
import * as hgss from '../tables';
import type { Texts } from '../texts';

/** Cada líder, con la clave de su nombre en `texts` (ADR 0075). */
export type LeaderTable = readonly (readonly [key: keyof Texts['leaders'], level: number])[];

const leaders = new Map<string, LeaderTable>([
  [hgssData.storyId, hgss.LEADERS],
  [ptData.storyId, pt.LEADERS],
  [dpData.storyId, dp.LEADERS],
]);

/** Los de ese programa, con sus nombres en ese idioma, o null si aún no se han hecho. */
export const leadersOf = ({ storyId }: Pick<Program, 'storyId'>, texts: Texts): Leaders | null =>
  leaders.get(storyId)?.map(([key, level]) => [texts.leaders[key], level] as const) ?? null;
