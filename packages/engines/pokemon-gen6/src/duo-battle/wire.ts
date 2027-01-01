// Los paquetes de un combate en pareja de X e Y (ADR 0038) o entre dos jugadores (ADR 0058): los del juego, tal cual, y los de ss-link, que van con ellos en el
// mismo orden y nunca llegan al juego. La experiencia y el premio no viajan: cada juego calcula los de los suyos.
import { type BattleResult, decodePartyPk6, type DuoPacket, isEmptyPk6, MAX_SPECIES_GEN6, PK6_PARTY_SIZE, WIRE_PARTY_MAX } from '@ss-link/family-pokemon';

/** Las órdenes del combate por conexión del juego. */
export const ORDER = {
  version: 1,
  rules: 2,
  /** El equipo de cada jugador; y los de los dos rivales, que los manda quien decide. */
  party: 3,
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
  /** Al empezar: el escenario y la música de su combate. */
  hello: 0xf0,
  /** El combate ha acabado, y cómo. Del retado. */
  end: 0xf1,
  /** Con salvajes (ADR 0050), los dos del retado: antes de su `hello`, lo que decide si una Ball captura; y antes de `end`, el que ha capturado el compañero. */
  wild: 0xf2,
  caught: 0xf3,
  /** En un reto entre jugadores, cómo ha quedado el lado 1. Del lado 0. */
  score: 0xf4,
} as const;

/** El escenario y la música, tal como van en la preparación. */
export const SCENE_SIZE = 24;
/** Lo que va delante del escenario: la hora, el tiempo y el terreno. */
export const SITUATION_SIZE = 40;
/**
 * Cada juego hace su cuenta de si una Ball captura, con el azar del combate, que es el mismo en los dos, y con cosas de su partida, que
 * no lo son. Para que salga lo mismo, las dos llevan lo del retado.
 */
export interface WildMet {
  situation: Uint8Array;
  /** Las marcas del combate, que dicen si es pescando, en el agua o en la hierba alta. */
  marks: number;
  /** Al principio de la aventura, la Ball no falla. */
  sure: boolean;
  /** El Poder O que ayuda a capturar, o 0. */
  power: number;
  /** El momento del día, para la Ocaso Ball. */
  hour: number;
  /** Cuántas especies tiene, para la captura crítica; y si ya tenía las de los dos salvajes, para la Acopio Ball. */
  caught: number;
  had: [boolean, boolean];
}
const MET = { marks: SITUATION_SIZE, sure: 44, power: 45, hour: 46, had: 47, caught: 48, size: 52 } as const;
/** Los niveles de los Poderes O, y los momentos del día, que admite el juego. */
const [MAX_POWER, MAX_HOUR] = [0x40, 4];
const TEAM_SIZE = WIRE_PARTY_MAX * PK6_PARTY_SIZE;
/** Delante del equipo de un rival, su puesto. */
const FOE_HEAD = 4;
const SIZES: Readonly<Record<number, number>> = {
  [ORDER.version]: 4,
  [ORDER.rules]: 24,
  [ORDER.party]: TEAM_SIZE,
  [ORDER.foesParty]: FOE_HEAD + TEAM_SIZE,
  [ORDER.profile]: 368,
  [ORDER.foe]: 192,
};
/** Lo más que se ha visto en uno de un turno son 148. */
const MAX_TURN = 1024;
/** Solo las manda quien decide el combate. */
const FROM_LEAD: readonly number[] = [ORDER.rules, ORDER.foesParty, ORDER.foe, ORDER.ask];

/** En las colas del juego, delante de cada paquete: a quién o de quién es, su orden, su tamaño y si el juego ya lo ha cogido. */
export const HEADER = 16;
/** Para los dos; si no, un bit por consola. */
export const TO_ALL = 0xff;

const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const padded = (size: number) => (size + 3) & ~3;

export const targetOf = (type: number): number | null => (type >> 4 === 0 ? null : (type >> 4) - 1);
export const orderOf = (type: number): number => type & 0xf;
export const isOrder = (type: number): boolean => type < OURS.sync;

/** Si lo que llega del otro se puede usar: de un tipo conocido, con su tamaño y, si es un equipo, con todos sus Pokémon enteros. */
export function isSafe({ from, type, data }: DuoPacket): boolean {
  if (from !== 0 && from !== 1) return false;
  if (type === OURS.sync) return data.length === 4;
  if (type === OURS.hello) return data.length === SCENE_SIZE;
  if (type === OURS.end) return from === 0 && data.length === 1 && data[0] <= 1;
  if (type === OURS.wild) return from === 0 && data.length === MET.size && isMet(data);
  if (type === OURS.caught) return from === 0 && data.length === PK6_PARTY_SIZE && decodePartyPk6(data) !== null;
  if (!Number.isInteger(type) || type < 0 || type >> 4 > 2) return false;
  const order = orderOf(type);
  if (order < ORDER.version || order > ORDER.reply || (from !== 0 && FROM_LEAD.includes(order))) return false;
  if (order >= ORDER.ask) return data.length > 0 && data.length <= MAX_TURN;
  // Lo que no es de un turno va siempre a los dos.
  if (targetOf(type) !== null || SIZES[order] !== data.length) return false;
  if (order === ORDER.party) return isTeam(data);
  return order !== ORDER.foesParty || ((data[0] === 1 || data[0] === 3) && isTeam(data.subarray(FOE_HEAD), true));
}

/** Lo de un reto entre jugadores: enfrente hay otro jugador, así que no hay rivales del juego ni capturas. */
export function fitsVersus(packet: DuoPacket): boolean {
  const { from, type, data } = packet;
  if (type === OURS.score) return from === 0 && data.length === 1 && data[0] < RESULTS.length;
  if (type > OURS.hello || type === ORDER.foesParty || type === ORDER.foe) return false;
  return isSafe(packet);
}

/** Los Pokémon van delante, y los huecos vacíos, detrás. Vacío del todo solo puede ir el del segundo rival. */
function isTeam(data: Uint8Array, nobody = false): boolean {
  const slots = Array.from({ length: WIRE_PARTY_MAX }, (_, i) => data.subarray(i * PK6_PARTY_SIZE, (i + 1) * PK6_PARTY_SIZE));
  const count = slots.filter((raw) => decodePartyPk6(raw) !== null).length;
  return (count > 0 || nobody) && slots.every((raw, i) => (i < count ? decodePartyPk6(raw) !== null : isEmptyPk6(raw)));
}

const isMet = (data: Uint8Array): boolean =>
  data[MET.sure] <= 1 &&
  data[MET.power] <= MAX_POWER &&
  data[MET.hour] <= MAX_HOUR &&
  data[MET.had] <= 3 &&
  view(data).getUint16(MET.caught, true) <= MAX_SPECIES_GEN6;

export function wildPacket({ situation, marks, sure, power, hour, caught, had }: WildMet): DuoPacket {
  const data = new Uint8Array(MET.size);
  data.set(situation);
  view(data).setUint32(MET.marks, marks, true);
  data.set([sure ? 1 : 0, power, hour, (had[0] ? 1 : 0) | (had[1] ? 2 : 0)], MET.sure);
  view(data).setUint16(MET.caught, caught, true);
  return { from: 0, type: OURS.wild, data };
}
export const readWild = (data: Uint8Array): WildMet => ({
  situation: data.slice(0, SITUATION_SIZE),
  marks: view(data).getUint32(MET.marks, true),
  sure: data[MET.sure] === 1,
  power: data[MET.power],
  hour: data[MET.hour],
  caught: view(data).getUint16(MET.caught, true),
  had: [(data[MET.had] & 1) !== 0, (data[MET.had] & 2) !== 0],
});
export const caughtPacket = (mon: Uint8Array): DuoPacket => ({ from: 0, type: OURS.caught, data: mon.slice() });

/** En lo que hay que ver de un turno (`ask` que empieza por 8), una Ball: quién la lanza, su objeto y su dibujo. `null`, lo que cambia. */
const SHOW = 8;
const BALL = [0x69, 0, 0x22, 0, 0, 0, null, 0, 0, null, null, 0xff, 0xff, 0, 0, 0, 0x4f, 0, 0x8c];
const THROWER = BALL.indexOf(null);
/** El puesto (0 o 2) de quien ha lanzado la última Ball de un turno, o null si no hay ninguna. */
export function throwerIn(turn: Uint8Array): number | null {
  if (turn[0] !== SHOW) return null;
  for (let at = turn.length - BALL.length; at > 0; at--) {
    const seat = turn[at + THROWER];
    if ((seat === 0 || seat === 2) && BALL.every((b, i) => b === null || turn[at + i] === b)) return seat;
  }
  return null;
}

export const helloPacket = (from: number, scene: Uint8Array): DuoPacket => ({ from, type: OURS.hello, data: scene.slice() });
export const endPacket = (won: boolean): DuoPacket => ({ from: 0, type: OURS.end, data: Uint8Array.of(won ? 1 : 0) });
const RESULTS: readonly BattleResult[] = ['won', 'lost', 'draw'];
export const scorePacket = (result: BattleResult): DuoPacket => ({ from: 0, type: OURS.score, data: Uint8Array.of(RESULTS.indexOf(result)) });
export const readScore = (data: Uint8Array): BattleResult => RESULTS[data[0]];
export function syncPacket(from: number, point: number): DuoPacket {
  return { from, type: OURS.sync, data: new Uint8Array(Uint32Array.of(point).buffer) };
}
export const readSync = (data: Uint8Array): number => view(data).getUint32(0, true);

/** Los paquetes de la cola de salida del juego. Null si no cuadra. */
export function readOut(bytes: Uint8Array, from: number): DuoPacket[] | null {
  const v = view(bytes);
  const out: DuoPacket[] = [];
  for (let at = 0; at < bytes.length;) {
    if (at + HEADER > bytes.length) return null;
    const [to, order, size] = [v.getUint32(at, true), v.getUint32(at + 4, true), v.getUint32(at + 8, true)];
    if (order < ORDER.version || order > ORDER.reply || (to !== TO_ALL && to !== 1 && to !== 2) || at + HEADER + size > bytes.length) return null;
    out.push({ from, type: (to === TO_ALL ? 0 : to * TARGET) | order, data: bytes.slice(at + HEADER, at + HEADER + size) });
    at += HEADER + padded(size);
  }
  return out;
}

/** La cola de entrada: lo que el juego aún no ha cogido de `before`, y detrás, los que quepan de `packets`, que se quitan de ahí. */
export function fillIn(before: Uint8Array, packets: DuoPacket[], room: number): Uint8Array {
  const parts: Uint8Array[] = [];
  const v = view(before);
  for (let at = 0; at + HEADER <= before.length;) {
    const size = HEADER + padded(v.getUint32(at + 8, true));
    if (v.getUint32(at + 12, true) === 0) parts.push(before.slice(at, at + size));
    at += size;
  }
  let used = parts.reduce((n, p) => n + p.length, 0);
  for (; packets.length; packets.shift()) {
    const { from, type, data } = packets[0];
    const part = new Uint8Array(HEADER + padded(data.length));
    if (used + part.length > room) break;
    part.set(new Uint8Array(Uint32Array.of(from, orderOf(type), data.length, 0).buffer));
    part.set(data, HEADER);
    parts.push(part);
    used += part.length;
  }
  const all = new Uint8Array(used);
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  return all;
}
