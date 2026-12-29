// Las tablas de los combates en pareja de cada programa.
import { bossSources, type Sources } from '@ss-link/family-pokemon';
import type { Program } from '../game';
import * as dpBosses from '../games/dp/difficulty';
import dpData from '../games/dp/game.json';
import { LEAGUE as dpLeague } from '../games/dp/league';
import * as dp from '../games/dp/prize';
import * as hgssBosses from '../games/hgss/difficulty';
import hgssData from '../games/hgss/game.json';
import { FIRST_RIVAL } from '../games/pt/alone';
import * as ptBosses from '../games/pt/difficulty';
import ptData from '../games/pt/game.json';
import { LEAGUE as ptLeague } from '../games/pt/league';
import * as pt from '../games/pt/prize';
import * as hgss from '../tables';
import type { League } from './league';
import type { Prizes } from './prize';

export interface DuoTables {
  prizes: Prizes;
  /** Los jefes de la dificultad (ADR 0047). Sin ellos no se ofrece ningún ajuste, tampoco a solas. */
  sources?: Sources;
  /** La Liga en pareja (ADR 0057). */
  league?: League;
  /** Entrenadores cuyo combate no se retiene. */
  alone?: ReadonlySet<number>;
}

const tables = new Map<string, DuoTables>([
  [hgssData.storyId, { prizes: hgss.PRIZES, sources: bossSources(hgssBosses), league: hgss.LEAGUE }],
  [ptData.storyId, { prizes: pt.PRIZES, sources: bossSources(ptBosses), league: ptLeague, alone: new Set(FIRST_RIVAL) }],
  [dpData.storyId, { prizes: dp.PRIZES, sources: bossSources(dpBosses), league: dpLeague }],
]);

/** Las de ese programa, o null si aún no se han hecho. */
export const duoTables = ({ storyId }: Pick<Program, 'storyId'>): DuoTables | null => tables.get(storyId) ?? null;
