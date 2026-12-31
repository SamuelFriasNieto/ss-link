// Los mensajes de un intercambio (ADR 0082), por su propio canal: una app anterior no los ve. Lo que llega se valida entero.
import { isRoomId, withoutHidden } from '@ss-link/core';
import { isWireFormat, parseTradeTrainer, parseWirePokemon, type TradeStatus, type WirePokemon } from '@ss-link/family-pokemon';
import { isLanguage } from '../language';

export const TRADE_CHANNEL = 'friend-panel.trade';

/** De qué intercambio es un mensaje: las sesiones de los dos, la de quien lo pidió y su contador de peticiones. */
export interface TradeRoute {
  source: string;
  target: string;
  owner: string;
  n: number;
}

/**
 * Los dos Pokémon exactos de los que se habla: la vuelta (se puede hacer un cambio detrás de otro) y el número de la oferta de
 * cada uno, visto por quien lo manda. Quien cambia de oferta deja sin valor lo que se dijo de la anterior.
 */
export interface Deal {
  round: number;
  mine: number;
  yours: number;
}

export type TradeAction =
  /** Pedirlo, y las respuestas. `cancel`: retirar la petición o irse. */
  | { t: 'ask' | 'accept' | 'reject' | 'busy' | 'cancel' }
  | { t: 'offer'; round: number; rev: number; mon: WirePokemon | null }
  /** `on: false`: se echa atrás, o su juego no ha podido prepararse. */
  | ({ t: 'confirm'; on: boolean } & Deal)
  /** Su juego está parado, con los dos Pokémon listos. `go`: ya lo está haciendo. */
  | ({ t: 'prepared'; go: boolean } & Deal);

export type TradeMsg = { v: 1 } &
  /** `lang`: en qué idioma está `status.busy` (ADR 0075). */
  ({ t: 'ready'; source: string; you: string; revision: number; status: TradeStatus; lang: string } | (TradeRoute & TradeAction));

const token = (x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(x);
const count = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const BUSY_MAX = 80;

function statusOf(x: unknown): TradeStatus | null {
  if (!record(x) || !token(x.rules) || !isWireFormat(x.format)) return null;
  const { rules, format, busy } = x;
  if (busy !== null && (typeof busy !== 'string' || !busy.length || busy.length > BUSY_MAX || withoutHidden(busy) !== busy)) return null;
  const trainer = x.trainer === null ? null : parseTradeTrainer(x.trainer);
  return x.trainer !== null && trainer === null ? null : { rules, format, trainer, busy };
}

const dealOf = ({ round, mine, yours }: Record<string, unknown>): Deal | null => (count(round) && count(mine) && count(yours) ? { round, mine, yours } : null);

export function parseTrade(x: unknown): TradeMsg | null {
  if (!record(x) || x.v !== 1 || !token(x.source)) return null;
  const { source, target, owner, n, t } = x;
  if (t === 'ready') {
    const status = statusOf(x.status);
    return status && isRoomId(x.you) && count(x.revision) && isLanguage(x.lang)
      ? { v: 1, t, source, you: x.you, revision: x.revision, status, lang: x.lang }
      : null;
  }
  if (!token(target) || source === target || (owner !== source && owner !== target) || !count(n) || !n) return null;
  const route = { v: 1, source, target, owner, n } as const;
  switch (t) {
    case 'ask':
      return owner === source ? { ...route, t } : null;
    case 'accept':
    case 'reject':
    case 'busy':
    case 'cancel':
      return { ...route, t };
    case 'offer': {
      const mon = x.mon === null ? null : parseWirePokemon(x.mon);
      return count(x.round) && count(x.rev) && (x.mon === null || mon) ? { ...route, t, round: x.round, rev: x.rev, mon } : null;
    }
    case 'confirm': {
      const deal = dealOf(x);
      return deal && typeof x.on === 'boolean' ? { ...route, t, ...deal, on: x.on } : null;
    }
    case 'prepared': {
      const deal = dealOf(x);
      return deal && typeof x.go === 'boolean' ? { ...route, t, ...deal, go: x.go } : null;
    }
    default:
      return null;
  }
}
