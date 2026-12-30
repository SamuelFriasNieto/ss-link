import { isRoomId, withoutHidden } from '@ss-link/core';
import {
  type BattleOptions,
  type BattleResult,
  isWireFormat,
  parseWirePokemon,
  type PlayerStatus,
  type WirePokemon,
  WIRE_PARTY_MAX,
} from '@ss-link/family-pokemon';
import { type DataMsg, MAX_DATA_CHARS, parseData } from '../duo/wire';
import { isLanguage } from '../language';

export const CHALLENGE_CHANNEL = 'friend-panel.challenge';

export interface Route {
  source: string;
  target: string;
  /** Sesión de quien coordina y su contador de retos. */
  owner: string;
  n: number;
}

export type Action =
  | { t: 'offer'; options: BattleOptions }
  | { t: 'accept'; money: number; options: BattleOptions; counter?: { n: number; options: BattleOptions }; team: WirePokemon[] }
  | { t: 'confirm'; options: BattleOptions; team: WirePokemon[] }
  | { t: 'prepared' | 'start' | 'started' | 'cancel' | 'reject' | 'busy' | 'surrender' }
  | { t: 'data'; data: DataMsg }
  | { t: 'result'; result: BattleResult };

export type ChallengeMsg = { v: 1 } &
  /** `lang`: en qué idioma está `status.busy`; sin él, en español (ADR 0075). Una app anterior no lo manda, y lo ignora. */
  ({ t: 'ready'; source: string; you: string; revision: number; status: PlayerStatus; lang?: string } | (Route & Action));

const token = (x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(x);
const count = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const money = (x: unknown): x is number => count(x) && x <= 999999;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export function optionsOf(x: unknown): BattleOptions | null {
  if (!record(x) || !money(x.wager) || typeof x.exp !== 'boolean' || typeof x.double !== 'boolean') return null;
  return { wager: x.wager, exp: x.exp, double: x.double };
}

function statusOf(x: unknown): PlayerStatus | null {
  if (!record(x) || !token(x.rules) || !isWireFormat(x.format) || !money(x.money) || !count(x.fighters) || x.fighters > WIRE_PARTY_MAX) return null;
  if (x.busy !== null && (typeof x.busy !== 'string' || !x.busy.length || x.busy.length > 80 || withoutHidden(x.busy) !== x.busy)) return null;
  return { rules: x.rules, format: x.format, money: x.money, fighters: x.fighters, busy: x.busy };
}

/** Todo el equipo, del mismo formato: un juego solo sabe leer el suyo. */
export function teamOf(x: unknown): WirePokemon[] | null {
  if (!Array.isArray(x) || !x.length || x.length > WIRE_PARTY_MAX) return null;
  const team: WirePokemon[] = [];
  for (const raw of x) {
    const mon = parseWirePokemon(raw);
    if (!mon || mon.format !== (team[0] ?? mon).format) return null;
    team.push(mon);
  }
  return team;
}

export function parseChallenge(x: unknown): ChallengeMsg | null {
  if (!record(x) || x.v !== 1 || !token(x.source)) return null;
  const { source, target, owner, n, t } = x;
  if (t === 'ready') {
    const status = statusOf(x.status);
    if (x.lang !== undefined && !isLanguage(x.lang)) return null;
    return status && isRoomId(x.you) && count(x.revision)
      ? { v: 1, t, source, you: x.you, revision: x.revision, status, ...(x.lang === undefined ? {} : { lang: x.lang }) }
      : null;
  }
  if (!token(target) || source === target || (owner !== source && owner !== target) || !count(n) || !n) return null;
  const route = { v: 1, source, target, owner, n } as const;
  switch (t) {
    case 'offer': {
      const options = optionsOf(x.options);
      return options && owner === source ? { ...route, t, options } : null;
    }
    case 'accept':
    case 'confirm': {
      const team = teamOf(x.team);
      const options = optionsOf(x.options);
      if (!team || !options) return null;
      if (t === 'confirm') return { ...route, t, team, options };
      if (!money(x.money)) return null;
      const accept = { ...route, t, team, money: x.money, options } as const;
      if (x.counter === undefined) return accept;
      if (!record(x.counter) || !count(x.counter.n) || !x.counter.n) return null;
      const offer = optionsOf(x.counter.options);
      return offer && { ...accept, counter: { n: x.counter.n, options: offer } };
    }
    case 'data': {
      const data = parseData(x.data);
      return data && data.p.reduce((sum, p) => sum + p[2].length + 16, 0) <= MAX_DATA_CHARS ? { ...route, t, data } : null;
    }
    case 'result':
      return x.result === 'won' || x.result === 'lost' || x.result === 'draw' ? { ...route, t, result: x.result } : null;
    case 'prepared':
    case 'start':
    case 'started':
    case 'cancel':
    case 'reject':
    case 'busy':
    case 'surrender':
      return { ...route, t };
    default:
      return null;
  }
}
