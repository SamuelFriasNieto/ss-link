// Los paquetes de un combate en pareja de Blanco y Negro (ADR 0038): los del juego, tal cual, y los de ss-link, que van con
// ellos en el mismo orden y nunca llegan al juego.
import { type BattleResult, decodePartyPk5, type DuoPacket, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { FIRST_ORDER, HEADER, LOG_MAX, ROW_SLOT, TO_ALL } from './program';

/** Las órdenes del combate por conexión del juego, contadas desde la primera. */
export const ORDER = {
  version: 0,
  rules: 1,
  /** El equipo de cada jugador; y los de los dos rivales, que los manda quien decide. */
  party: 2,
  voice: 3,
  foesParty: 4,
  profile: 5,
  foe: 6,
  /** Lo que tiene que hacer cada juego, de quien decide; y lo que contesta. */
  ask: 7,
  reply: 8,
} as const;
/** El tipo de un paquete del juego: su orden y, si no es para los dos, para quién (1, el retado; 2, el compañero). */
const TARGET = 0x10;

/** Los de ss-link. */
export const OURS = {
  /** El juego ha llegado a ese punto y espera al otro. */
  sync: 0x40,
  /** Al empezar: su reparto, su tope y el escenario de su combate con la música. */
  hello: 0xf0,
  /** El combate ha acabado: el resultado y lo que gana cada uno del equipo del compañero. Del retado. */
  end: 0xf1,
  /** El premio del combate tal como es en el juego, del compañero: el retado puede haber subido a los rivales (ADR 0047). */
  prize: 0xf2,
  /** Un salvaje que ha capturado el compañero, tal como queda (ADR 0050). Del retado, antes del final. */
  caught: 0xf3,
  /** Una Ball que ha lanzado el compañero (ADR 0050). Del retado: la copia del combate del compañero no siempre la gasta. */
  spent: 0xf4,
  /** En un reto entre jugadores (ADR 0058), cómo va para el lado 1: lo que lleva ganado y, al acabar, su resultado. Del lado 0. */
  score: 0xf5,
} as const;
const HELLO_SIZE = 0x1c;
/** Dos entrenadores al nivel 100: por cuatro veces lo que da su clase, que es un byte. */
const MAX_PRIZE = 2 * 100 * 4 * 255;
const TEAM = 6;
const GAIN_SIZE = 4 + 6 * 2;
const END_SIZE = 4 + TEAM * GAIN_SIZE;

const PARTY = { count: 4, mons: 8, max: TEAM };
export const PARTY_SIZE = PARTY.mons + PARTY.max * PK5_PARTY_SIZE;
/** El mayor mensaje de una orden de turno que se ha visto son 212 bytes. */
const MAX_TURN = 1024;
const SIZES: Readonly<Record<number, number>> = {
  [ORDER.version]: 4,
  [ORDER.rules]: 32,
  [ORDER.party]: PARTY_SIZE + 4,
  [ORDER.voice]: 4,
  [ORDER.foesParty]: PARTY_SIZE + 8,
  [ORDER.profile]: 32,
  [ORDER.foe]: 108,
};
/** Solo las manda quien decide el combate. */
const FROM_LEAD: readonly number[] = [ORDER.rules, ORDER.foesParty, ORDER.foe, ORDER.ask];

/** Lo que cada uno dice de sí mismo al empezar. */
export interface Hello {
  share: number;
  cap: number;
  /** El escenario, 16 bytes, y la música y la de la victoria, 4. */
  scene: Uint8Array;
}
/** Lo que ha ganado un Pokémon del equipo: puntos y esfuerzo, en el orden de los datos del juego. */
export interface Gain {
  exp: number;
  evs: number[];
}
export interface End {
  /** Con salvajes, huir y capturar también. */
  won: boolean;
  gains: Gain[];
}

/** Lo que el lado 0 de un reto dice del otro. `result`: null mientras no acabe. `gains`: todo lo que lleva, no lo último. */
export interface Score {
  result: BattleResult | null;
  gains: Gain[];
}
/** El primer byte de `score`. */
const RESULTS = [null, 'won', 'lost', 'draw'] as const;

const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);

export const targetOf = (type: number): number | null => (type >> 4 === 0 ? null : (type >> 4) - 1);
export const orderOf = (type: number): number => type & 0xf;
export const isOrder = (type: number): boolean => type < OURS.sync;

/** Si lo que llega del otro se puede usar: de un tipo conocido, con su tamaño y, si es un equipo, con todos sus Pokémon enteros. */
export function isSafe({ from, type, data }: DuoPacket): boolean {
  if (from !== 0 && from !== 1) return false;
  if (type === OURS.sync) return data.length === 2;
  if (type === OURS.hello) return data.length === HELLO_SIZE && helloFits(readHello(data));
  if (type === OURS.end) return from === 0 && data.length === END_SIZE;
  if (type === OURS.prize) return from === 1 && data.length === 4 && readPrize(data) <= MAX_PRIZE;
  if (type === OURS.caught) return from === 0 && data.length === PK5_PARTY_SIZE && isMon(data);
  if (type === OURS.spent) return from === 0 && data.length === 2 && isBall(readSpent(data));
  if (!Number.isInteger(type) || type < 0 || type >> 4 > 2 || orderOf(type) > ORDER.reply) return false;
  const order = orderOf(type);
  if (from !== 0 && FROM_LEAD.includes(order)) return false;
  // La versión sin nadie que la reciba solo a medias: lo que no es de un turno va siempre a los dos.
  if (order < ORDER.ask) {
    if (targetOf(type) !== null || SIZES[order] !== data.length) return false;
    return order in PARTY_AT ? hasParty(data, PARTY_AT[order]) : true;
  }
  return data.length > 0 && data.length <= MAX_TURN;
}

/** Lo de un reto entre jugadores: enfrente hay otro jugador, así que no hay rivales del juego, premio ni capturas. */
export function fitsVersus(packet: DuoPacket): boolean {
  const { from, type, data } = packet;
  if (type === OURS.score) return from === 0 && data.length === END_SIZE && data[0] < RESULTS.length;
  if (type > OURS.hello || [ORDER.foesParty, ORDER.foe].some((order) => order === type)) return false;
  return isSafe(packet);
}

/** Dónde empieza el equipo: en los de los rivales, detrás del puesto de quien lo lleva. */
const PARTY_AT: Readonly<Record<number, number>> = { [ORDER.party]: 0, [ORDER.foesParty]: 4 };

function hasParty(data: Uint8Array, at: number): boolean {
  const count = view(data).getUint32(at + PARTY.count, true);
  if (count < 1 || count > PARTY.max) return false;
  return Array.from({ length: count }, (_, i) => at + PARTY.mons + i * PK5_PARTY_SIZE).every((from) => isMon(data.subarray(from, from + PK5_PARTY_SIZE)));
}
function isMon(raw: Uint8Array): boolean {
  const mon = decodePartyPk5(raw);
  return mon !== null && mon.level >= 1 && mon.level <= 100;
}

const helloFits = ({ cap, share }: Hello) => cap <= 100 && share <= 0x10000;

export function helloPacket(from: number, { share, cap, scene }: Hello): DuoPacket {
  const data = new Uint8Array(HELLO_SIZE);
  view(data).setUint32(0, share, true);
  view(data).setUint32(4, cap, true);
  data.set(scene, 8);
  return { from, type: OURS.hello, data };
}
export function readHello(data: Uint8Array): Hello {
  return { share: view(data).getUint32(0, true), cap: view(data).getUint32(4, true), scene: data.slice(8) };
}

/** Un número y lo que gana cada uno del equipo. */
function gainsPacket(type: number, head: number, gains: readonly Gain[]): DuoPacket {
  const data = new Uint8Array(END_SIZE);
  const v = view(data);
  data[0] = head;
  gains.forEach(({ exp, evs }, i) => {
    v.setUint32(4 + i * GAIN_SIZE, exp, true);
    evs.forEach((n, k) => v.setUint16(8 + i * GAIN_SIZE + k * 2, n, true));
  });
  return { from: 0, type, data };
}
function readGains(data: Uint8Array): Gain[] {
  const v = view(data);
  return Array.from({ length: TEAM }, (_, i) => ({
    exp: v.getUint32(4 + i * GAIN_SIZE, true),
    evs: Array.from({ length: 6 }, (_e, k) => v.getUint16(8 + i * GAIN_SIZE + k * 2, true)),
  }));
}

export const endPacket = ({ won, gains }: End): DuoPacket => gainsPacket(OURS.end, won ? 1 : 0, gains);
export const readEnd = (data: Uint8Array): End => ({ won: data[0] === 1, gains: readGains(data) });
export const scorePacket = ({ result, gains }: Score): DuoPacket => gainsPacket(OURS.score, RESULTS.indexOf(result), gains);
export const readScore = (data: Uint8Array): Score => ({ result: RESULTS[data[0]], gains: readGains(data) });

export function prizePacket(prize: number): DuoPacket {
  const data = new Uint8Array(4);
  view(data).setUint32(0, prize, true);
  return { from: 1, type: OURS.prize, data };
}
export const readPrize = (data: Uint8Array): number => view(data).getUint32(0, true);

export const caughtPacket = (mon: Uint8Array): DuoPacket => ({ from: 0, type: OURS.caught, data: mon.slice() });

/** Las Poké Balls del juego: las de siempre, las de Bonguri y la Ball Ensueño. */
const BALLS = [
  [1, 16],
  [492, 500],
  [576, 576],
] as const;
const isBall = (item: number): boolean => BALLS.some(([from, to]) => item >= from && item <= to);
export const spentPacket = (item: number): DuoPacket => ({ from: 0, type: OURS.spent, data: Uint8Array.of(item & 0xff, item >> 8) });
export const readSpent = (data: Uint8Array): number => data[0] | (data[1] << 8);

export const syncPacket = (from: number, point: number): DuoPacket => ({ from, type: OURS.sync, data: Uint8Array.of(point & 0xff, point >> 8) });
export const readSync = (data: Uint8Array): number => data[0] | (data[1] << 8);

/** Los mensajes de la cola del juego. Null si no cuadra: entonces se ha leído a medias. */
export function readOut(bytes: Uint8Array, from: number): DuoPacket[] | null {
  const v = view(bytes);
  const out: DuoPacket[] = [];
  for (let at = 0; at < bytes.length;) {
    if (at + HEADER > bytes.length) return null;
    const [to, order, size] = [v.getUint16(at, true), v.getUint16(at + 2, true) - FIRST_ORDER, v.getUint16(at + 4, true)];
    if (order < 0 || order > ORDER.reply || (to !== TO_ALL && to > 1) || at + HEADER + size > bytes.length) return null;
    out.push({ from, type: (to === TO_ALL ? 0 : (to + 1) * TARGET) | order, data: bytes.slice(at + HEADER, at + HEADER + size) });
    at += HEADER + ((size + 3) & ~3);
  }
  return out;
}

/** Los que caben en la cola de entrada, tal como los lee el código. */
export function takeIn(packets: DuoPacket[], room: number): Uint8Array {
  const parts: Uint8Array[] = [];
  let used = 0;
  while (packets.length) {
    const { from, type, data } = packets[0];
    const size = HEADER + ((data.length + 3) & ~3);
    if (used + size > room) break;
    const part = new Uint8Array(size);
    const v = view(part);
    v.setUint16(0, from, true);
    v.setUint16(2, FIRST_ORDER + orderOf(type), true);
    v.setUint16(4, data.length, true);
    part.set(data, HEADER);
    parts.push(part);
    used += size;
    packets.shift();
  }
  const all = new Uint8Array(used);
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  return all;
}

/** Suma lo apuntado durante el combate para un jugador (en pareja, 0, el retado, y 2, el compañero; en un reto, 0 y 1), por el puesto en su equipo. */
export function sumGains(log: Uint8Array, count: number, player: 0 | 1 | 2, entry: number, row: number): Gain[] {
  const v = view(log);
  const gains = Array.from({ length: TEAM }, (): Gain => ({ exp: 0, evs: [0, 0, 0, 0, 0, 0] }));
  for (let i = 0; i < Math.min(count, LOG_MAX); i++) {
    if (v.getUint32(i * entry, true) !== player) continue;
    gains.forEach((_, place) => {
      const at = i * entry + 4 + place * row;
      const g = gains[log[at + ROW_SLOT] % TEAM];
      g.exp += v.getUint32(at, true);
      g.evs.forEach((__, k) => (g.evs[k] += log[at + 5 + k]));
    });
  }
  return gains;
}
