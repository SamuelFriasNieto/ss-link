// A quién se espera con cada número de medallas, y el nivel más alto de su equipo, en cada programa (ADR 0056).
import type { Program } from '../game';
import dpData from '../games/dp/game.json';
import * as dp from '../games/dp/leaders';
import hgssData from '../games/hgss/game.json';
import ptData from '../games/pt/game.json';
import * as pt from '../games/pt/leaders';
import * as hgss from '../tables';

export type Leaders = readonly (readonly [name: string, level: number])[];

const leaders = new Map<string, Leaders>([[hgssData.storyId, hgss.LEADERS], [ptData.storyId, pt.LEADERS], [dpData.storyId, dp.LEADERS]]);

/** Los de ese programa, o null si aún no se han hecho. */
export const leadersOf = ({ storyId }: Pick<Program, 'storyId'>): Leaders | null => leaders.get(storyId) ?? null;
