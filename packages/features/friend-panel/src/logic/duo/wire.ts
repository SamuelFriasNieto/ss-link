// Lo que la pareja manda por la sala (ADR 0031), en su propio canal: así una app que aún no la tiene no ve mensajes que
// no entiende en el del panel. Lo que llega de otro jugador se valida entero o se descarta entero.
import { parseStoryKeys, parseTrainerNumbers, parseWireRun, type WireRun } from '@ss-link/family-pokemon';

export const DUO_CHANNEL = 'friend-panel.duo';
export const DUO_VERSION = 1;

export type DuoMsg =
  /**
   * Mi partida (null sin partida de una historia que se pueda compartir), mi pareja en ella, y los jefes y los
   * entrenadores corrientes que he vencido (ADR 0033: una app anterior no manda estos, y no los entiende).
   */
  | { v: typeof DUO_VERSION; t: 'state'; run: WireRun | null; partner: WireRun | null; beaten: string[]; trainers: number[] }
  /** ¿Hacemos la historia en pareja? Con la partida que dice mi último `state`. */
  | { v: typeof DUO_VERSION; t: 'ask' }
  /** Retiro la petición. */
  | { v: typeof DUO_VERSION; t: 'cancel' }
  /** La respuesta. `taken`: no, porque mi partida ya tiene pareja. */
  | { v: typeof DUO_VERSION; t: 'answer'; yes: boolean; taken: boolean }
  /** Deshago la pareja. */
  | { v: typeof DUO_VERSION; t: 'end' };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
/** null vale; otra cosa, solo si es una partida que cuadra. `undefined`: no cuadra. */
const runOrNull = (x: unknown): WireRun | null | undefined => (x === null ? null : (parseWireRun(x) ?? undefined));

/** Un mensaje de la pareja que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseDuoMsg(x: unknown): DuoMsg | null {
  if (!isObj(x) || x.v !== DUO_VERSION) return null;
  const v = DUO_VERSION;
  switch (x.t) {
    case 'state': {
      const run = runOrNull(x.run);
      const partner = runOrNull(x.partner);
      const beaten = parseStoryKeys(x.beaten);
      const trainers = x.trainers === undefined ? [] : parseTrainerNumbers(x.trainers);
      if (run === undefined || partner === undefined || beaten === null || trainers === null) return null;
      return { v, t: 'state', run, partner, beaten, trainers };
    }
    case 'ask':
    case 'cancel':
    case 'end':
      return { v, t: x.t };
    case 'answer':
      return typeof x.yes === 'boolean' && typeof x.taken === 'boolean' ? { v, t: 'answer', yes: x.yes, taken: x.taken } : null;
    default:
      return null;
  }
}
