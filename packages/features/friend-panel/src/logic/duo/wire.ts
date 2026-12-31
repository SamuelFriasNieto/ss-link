// Lo que la pareja manda por la sala (ADR 0031), en su propio canal: así una app que aún no la tiene no ve mensajes que
// no entiende en el del panel. Lo que llega de otro jugador se valida entero o se descarta entero.
import { withoutHidden } from '@ss-link/core';
import { type DuoIntro, type DuoWild, type DuoSettings, parseStoryKeys, parseTrainerNumbers, parseWireRun, type WireRun } from '@ss-link/family-pokemon';
import { isLanguage } from '../language';

export const DUO_CHANNEL = 'friend-panel.duo';
export const DUO_VERSION = 1;

/** Los jefes y los entrenadores corrientes vencidos. */
export interface DuoProgress {
  beaten: string[];
  trainers: number[];
}

export type DuoMsg =
  /**
   * Mi partida (null sin partida de una historia que se pueda compartir), mi pareja en ella, y los jefes y los
   * entrenadores corrientes que he vencido (ADR 0033: una app anterior no manda estos, y no los entiende). `saved`: los
   * que tengo guardados en la partida (ADR 0043); no va si no se sabe, y una app anterior no lo manda.
   */
  | ({ v: typeof DUO_VERSION; t: 'state'; run: WireRun | null; partner: WireRun | null; saved?: DuoProgress; settings?: SettingsEdit } & DuoProgress)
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

/** Último milisegundo representable por Date. Si se alcanza se aplica el desempate. */
export const MAX_EDIT_TIME = 8_640_000_000_000_000;
export type SettingsEdit = DuoSettings & { at: number };

const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const isOffset = (x: unknown): x is number | null => x === null || (typeof x === 'number' && Number.isInteger(x) && Math.abs(x) <= 50);

export function parseSettings(x: unknown): DuoSettings | null {
  if (!isObj(x)) return null;
  const { difficulty, bosses, trainers } = x;
  if (difficulty !== 'Normal' && difficulty !== 'Hard' && difficulty !== 'Harder') return null;
  return isOffset(bosses) && isOffset(trainers) ? { difficulty, bosses, trainers } : null;
}

export function parseEdit(x: unknown): SettingsEdit | null {
  const settings = parseSettings(x);
  return settings && isObj(x) && isCount(x.at) && x.at <= MAX_EDIT_TIME ? { ...settings, at: x.at } : null;
}

/** Lo vencido, o null si algo no cuadra. */
export function parseProgress(x: unknown): DuoProgress | null {
  if (!isObj(x)) return null;
  const beaten = parseStoryKeys(x.beaten);
  const trainers = parseTrainerNumbers(x.trainers);
  return beaten && trainers && { beaten, trainers };
}

/** Un mensaje de la pareja que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseDuoMsg(x: unknown): DuoMsg | null {
  if (!isObj(x) || x.v !== DUO_VERSION) return null;
  const v = DUO_VERSION;
  switch (x.t) {
    case 'state': {
      const settings = x.settings === undefined ? undefined : parseEdit(x.settings);
      if (settings === null) return null;
      const run = runOrNull(x.run);
      const partner = runOrNull(x.partner);
      const won = parseProgress({ beaten: x.beaten, trainers: x.trainers === undefined ? [] : x.trainers });
      const saved = x.saved === undefined ? undefined : parseProgress(x.saved);
      if (run === undefined || partner === undefined || won === null || saved === null) return null;
      return { v, t: 'state', run, partner, ...won, ...(settings ? { settings } : {}), ...(saved ? { saved } : {}) };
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

// ---- Los combates en pareja (ADR 0057), en otro canal propio: una app anterior no los tiene y no debe verlos.

export const BATTLE_CHANNEL = 'friend-panel.battle';
export const BATTLE_VERSION = 1;

/** Un paquete del juego: de quién es (0, el retado; 1, el compañero), su tipo y sus datos en base64. */
export type WirePacket = [from: number, type: number, data: string];

/** `n`: el número del primer paquete que lleva; `ack`: cuántos paquetes del otro han llegado ya, en orden. */
export interface DataMsg {
  n: number;
  ack: number;
  p: WirePacket[];
}

export type BattleMsg =
  /**
   * Puedo unirme a tus combates (o no, y por qué, si no es pasajero), y en cuál estoy. Se manda al aparecer la pareja y cada
   * vez que cambia. `wild`: puedo unirme ya a unos salvajes tuyos (ADR 0050). `ahead`: los rivales compartidos (`seat`) que
   * mi partida aún tiene por delante sin salir de donde está, como los miembros de la Liga que me quedan (ADR 0057); si te
   * reta uno de ellos, espérame. No va si está vacío. Una app anterior no manda ninguno de los dos. `lang`: en qué idioma
   * está `why`; sin él, en español (ADR 0075).
   */
  | { v: typeof BATTLE_VERSION; t: 'ready'; able: boolean; battle: string | null; why?: string; lang?: string; wild?: true; ahead?: string[] }
  /**
   * Me ha retado un entrenador: ¿te unes? Con el escenario de mi combate, para que el tuyo sea igual. Con `wild`, son unos
   * salvajes, sin entrenadores, y no se pregunta (ADR 0050). Con `seat`, el contrario reta a cada uno en su juego, y `cleared`
   * dice si mi partida ya lo ha superado (ADR 0057); una app anterior no los manda. Con entrenadores, `intro`: la entrada y
   * la música que mi juego eligió para ellos (los salvajes ya las llevan en `wild`); una app anterior no la manda.
   */
  | {
      v: typeof BATTLE_VERSION;
      t: 'invite';
      battle: string;
      trainers: number[];
      names: string[];
      scene?: number;
      wild?: DuoWild;
      intro?: DuoIntro;
      seat?: string;
      cleared?: true;
    }
  | { v: typeof BATTLE_VERSION; t: 'answer'; battle: string; yes: boolean }
  /** El compañero ya está preparado en su mapa: el combate puede empezar. */
  | { v: typeof BATTLE_VERSION; t: 'here'; battle: string; level?: number }
  /** Ya no hay combate: se ha retirado la pregunta, o quien lo dice se ha salido de él. */
  | { v: typeof BATTLE_VERSION; t: 'over'; battle: string }
  /** Paquetes del juego, en orden (`DataMsg`). */
  | { v: typeof BATTLE_VERSION; t: 'data'; battle: string; n: number; ack: number; p: WirePacket[] };

/** Lo que cabe: un mensaje entero de la sala son 16 KiB (ADR 0014). El paquete más grande es el equipo de un rival en X e Y, 1564 bytes; una app anterior admite 1500, y no tiene esos combates. */
export const MAX_PACKET_BYTES = 1600;
export const MAX_DATA_CHARS = 12 * 1024;
export const MAX_PACKETS = 400;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** Un motivo para enseñar: texto corto y sin caracteres ocultos. */
const isReason = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80 && withoutHidden(x) === x;
const isBattleId = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9]{1,16}$/.test(x);
const isSeat = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9-]{1,16}$/.test(x);
/** Como mucho, los de la Liga: en Blanco y Negro, el Alto Mando, N y Ghechis. */
const MAX_AHEAD = 6;
const isTrainer = (x: unknown): x is number => isCount(x) && x > 0 && x < 0x10000;
const isPacket = (x: unknown): x is WirePacket =>
  Array.isArray(x) &&
  x.length === 3 &&
  (x[0] === 0 || x[0] === 1) &&
  isCount(x[1]) &&
  x[1] < 0x100 &&
  typeof x[2] === 'string' &&
  x[2].length <= Math.ceil(MAX_PACKET_BYTES / 3) * 4 &&
  BASE64.test(x[2]);

/** La entrada y la música de un combate, números del juego (lo valida también el motor). */
function parseIntro(x: unknown): DuoIntro | null {
  if (!isObj(x)) return null;
  const { transition, music } = x;
  if (!isCount(transition) || transition > 0xffff || !isCount(music) || music > 0xffff) return null;
  return { transition, music };
}

/** Dos salvajes: sus especies (como mucho las de la Gen 4: lo valida también el motor), la entrada y la música. */
function parseWild(x: unknown): DuoWild | null {
  if (!isObj(x)) return null;
  const { species } = x;
  if (!Array.isArray(species) || species.length < 1 || species.length > 2 || !species.every((s) => isCount(s) && s > 0 && s <= 0xffff)) return null;
  const intro = parseIntro(x);
  return intro && { species: [...species] as number[], ...intro };
}

/** Un mensaje de los combates que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseBattleMsg(x: unknown): BattleMsg | null {
  if (!isObj(x) || x.v !== BATTLE_VERSION) return null;
  const v = BATTLE_VERSION;
  if (x.t === 'ready') {
    if (typeof x.able !== 'boolean' || !(x.battle === null || isBattleId(x.battle))) return null;
    if (x.why !== undefined && !isReason(x.why)) return null;
    if (x.lang !== undefined && !isLanguage(x.lang)) return null;
    if (x.wild !== undefined && typeof x.wild !== 'boolean') return null;
    const { ahead } = x;
    if (ahead !== undefined && !(Array.isArray(ahead) && ahead.length <= MAX_AHEAD && ahead.every(isSeat))) return null;
    const seats = ahead && ahead.length > 0 ? { ahead: [...ahead] as string[] } : {};
    return {
      v,
      t: 'ready',
      able: x.able,
      battle: x.battle,
      ...(x.why === undefined ? {} : { why: x.why }),
      ...(x.lang === undefined ? {} : { lang: x.lang }),
      ...(x.wild === true ? { wild: true as const } : {}),
      ...seats,
    };
  }
  if (!isBattleId(x.battle)) return null;
  const battle = x.battle;
  switch (x.t) {
    case 'invite': {
      const { trainers, names } = x;
      const wild = x.wild === undefined ? undefined : parseWild(x.wild);
      if (wild === null) return null;
      // Unos salvajes llevan las suyas en `wild`.
      const intro = x.intro === undefined ? undefined : wild ? null : parseIntro(x.intro);
      if (intro === null) return null;
      if (!Array.isArray(trainers) || trainers.length < (wild ? 0 : 1) || trainers.length > (wild ? 0 : 2) || !trainers.every(isTrainer)) return null;
      if (!Array.isArray(names) || names.length > 2 || !names.every((n) => typeof n === 'string' && n.length <= 16)) return null;
      if (x.scene !== undefined && !(isCount(x.scene) && x.scene <= 0xffff)) return null;
      // Un contrario compartido es siempre un entrenador (ADR 0057).
      if (x.seat !== undefined && (!isSeat(x.seat) || wild)) return null;
      if (x.cleared !== undefined && (typeof x.cleared !== 'boolean' || x.seat === undefined)) return null;
      const seat = x.seat === undefined ? {} : { seat: x.seat, ...(x.cleared === true ? { cleared: true as const } : {}) };
      return {
        v,
        t: 'invite',
        battle,
        trainers: [...trainers],
        names: [...names],
        ...(x.scene === undefined ? {} : { scene: x.scene }),
        ...(wild ? { wild } : {}),
        ...(intro ? { intro } : {}),
        ...seat,
      };
    }
    case 'answer':
      return typeof x.yes === 'boolean' ? { v, t: 'answer', battle, yes: x.yes } : null;
    case 'here':
      if (x.level !== undefined && (!isCount(x.level) || x.level < 1 || x.level > 100)) return null;
      return { v, t: x.t, battle, ...(x.level ? { level: x.level } : {}) };
    case 'over':
      return { v, t: x.t, battle };
    case 'data': {
      const data = parseData(x);
      return data && { v, t: 'data', battle, ...data };
    }
    default:
      return null;
  }
}

/** El transporte se comparte. Cada canal comprueba su propio destinatario y combate. */
export function parseData(x: unknown): DataMsg | null {
  if (!isObj(x) || !isCount(x.n) || !isCount(x.ack) || !Array.isArray(x.p) || x.p.length > MAX_PACKETS || !x.p.every(isPacket)) return null;
  return { n: x.n, ack: x.ack, p: x.p.map(([a, b, c]) => [a, b, c]) };
}
