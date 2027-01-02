// Lo que viaja entre los dos juegos de un combate en pareja de Esmeralda (ADR 0038). El del retado manda las órdenes del combate, y el del
// compañero, lo que elige; los dos reciben lo mismo y en el mismo orden. Aquí se comprueba todo antes de que llegue al juego.
import { decodePartyPk3, type DuoPacket, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { FLAG, KIND, RECORD, SPEECH } from './program';

export const PACKET = {
  /** Cada juego, al empezar: quién es y con quién lucha (`Hello`). */
  hello: 0xf0,
  /** Del retado: dónde es el combate y los dos equipos, ya hechos (`Teams`). */
  teams: 0xf1,
  /** Del compañero: ya los tiene, y su pantalla está lista. */
  ready: 0xf2,
  /** Del retado: órdenes y avisos del combate, enteros, tal como los apunta el juego (`program.ts`). */
  orders: 0xf3,
  /** Del compañero: lo que ha elegido. */
  answer: 0xf4,
  /** Del retado: cómo ha acabado, y el premio. */
  end: 0xf5,
  /** Del retado, antes de los equipos: lo que dice cada entrenador al perder, con las letras del juego y su final. */
  speech: 0xf6,
  /** Del retado, justo antes del final: el salvaje que ha capturado el compañero. */
  caught: 0xf7,
  /** Entre jugadores, cada juego al empezar: quién es (`Rival`). */
  rival: 0xf8,
  /** Entre jugadores, del lado 0: cómo ha quedado, en cuanto se sabe. El final (`end`) llega cuando ya se ha visto todo. */
  score: 0xf9,
} as const;

/** Los que lleva cada uno, y los de un equipo. */
export const EACH = 3;
export const TEAM = 6;
const TEAM_BYTES = TEAM * PK3_PARTY_SIZE;
/** El nombre, con las letras del juego y su final. */
export const NAME_SIZE = 8;
export const END_OF_TEXT = 0xff;

export interface Hello {
  name: Uint8Array;
  /** Es la chica. */
  girl: boolean;
  /** Los que luchan, como los guarda el juego: entre uno y tres. */
  mons: Uint8Array[];
}
const HELLO = { girl: NAME_SIZE, count: NAME_SIZE + 1, mons: NAME_SIZE + 4 };

export function helloPacket(from: number, { name, girl, mons }: Hello): DuoPacket {
  const data = new Uint8Array(HELLO.mons + mons.length * PK3_PARTY_SIZE);
  data.set(name);
  data[HELLO.girl] = girl ? 1 : 0;
  data[HELLO.count] = mons.length;
  mons.forEach((mon, i) => data.set(mon, HELLO.mons + i * PK3_PARTY_SIZE));
  return { from, type: PACKET.hello, data };
}
export const readHello = (data: Uint8Array): Hello => ({
  name: data.slice(0, NAME_SIZE),
  girl: data[HELLO.girl] === 1,
  mons: Array.from({ length: data[HELLO.count] }, (_, i) => data.slice(HELLO.mons + i * PK3_PARTY_SIZE, HELLO.mons + (i + 1) * PK3_PARTY_SIZE)),
});
const isMon = (raw: Uint8Array): boolean => decodePartyPk3(raw) !== null;
const isName = (name: Uint8Array): boolean => name.includes(END_OF_TEXT) && name[0] !== END_OF_TEXT;
function isHello(data: Uint8Array): boolean {
  const count = data[HELLO.count];
  if (!(count >= 1 && count <= EACH) || data.length !== HELLO.mons + count * PK3_PARTY_SIZE) return false;
  const { name, mons } = readHello(data);
  return isName(name) && mons.every(isMon);
}

/** Un jugador que lucha contra el otro. Los equipos ya los tienen los dos, y el fondo es el del sitio de cada uno. */
export type Rival = Pick<Hello, 'name' | 'girl'>;
export const rivalPacket = (from: number, { name, girl }: Rival): DuoPacket => ({ from, type: PACKET.rival, data: Uint8Array.of(...name, girl ? 1 : 0) });
export const readRival = (data: Uint8Array): Rival => ({ name: data.slice(0, NAME_SIZE), girl: data[NAME_SIZE] === 1 });
const isRival = (data: Uint8Array): boolean => data.length === NAME_SIZE + 1 && isName(readRival(data).name);

/** Los dos textos seguidos. El que no hay, solo con su final. */
export const speechPacket = (texts: readonly Uint8Array[]): DuoPacket => {
  const data = new Uint8Array(texts.reduce((n, t) => n + t.length, 0));
  let at = 0;
  for (const text of texts) {
    data.set(text, at);
    at += text.length;
  }
  return { from: 0, type: PACKET.speech, data };
};
export function readSpeech(data: Uint8Array): Uint8Array[] {
  const end = data.indexOf(END_OF_TEXT) + 1;
  return [data.slice(0, end), data.slice(end)];
}
const isSpeech = (data: Uint8Array): boolean =>
  data.filter((b) => b === END_OF_TEXT).length === 2 && data.at(-1) === END_OF_TEXT && readSpeech(data).every((text) => text.length <= SPEECH.size);

export interface Teams {
  /** Dónde es: lo que decide el fondo. */
  environment: number;
  scene: number;
  /** Solo hay un entrenador enfrente, o dos salvajes: los de ese lado van seguidos. */
  single: boolean;
  /** Los dos equipos enteros: los tres primeros nuestros son del retado, y los demás, del compañero. Los huecos vacíos, a cero. */
  ours: Uint8Array;
  foes: Uint8Array;
}
const TEAMS = { environment: 0, scene: 1, single: 2, ours: 4, foes: 4 + TEAM_BYTES, size: 4 + 2 * TEAM_BYTES };
/** Los fondos que tiene el juego: los de los sitios y los de los mapas. */
const MOST = { environment: 9, scene: 8 };

export function teamsPacket({ environment, scene, single, ours, foes }: Teams): DuoPacket {
  const data = new Uint8Array(TEAMS.size);
  data.set([environment, scene, single ? 1 : 0]);
  data.set(ours, TEAMS.ours);
  data.set(foes, TEAMS.foes);
  return { from: 0, type: PACKET.teams, data };
}
export const readTeams = (data: Uint8Array): Teams => ({
  environment: data[TEAMS.environment],
  scene: data[TEAMS.scene],
  single: data[TEAMS.single] === 1,
  ours: data.slice(TEAMS.ours, TEAMS.foes),
  foes: data.slice(TEAMS.foes),
});
const slots = (team: Uint8Array) => Array.from({ length: TEAM }, (_, i) => team.subarray(i * PK3_PARTY_SIZE, (i + 1) * PK3_PARTY_SIZE));
/** Un hueco vacío, como lo deja el juego: a cero, menos el byte que dice que no lleva carta. */
const NO_MAIL = { at: 0x55, value: 0xff };
export const isEmptySlot = (raw: Uint8Array): boolean => raw.every((b, i) => b === 0 || (i === NO_MAIL.at && b === NO_MAIL.value));
function isTeams(data: Uint8Array): boolean {
  if (data.length !== TEAMS.size || data[TEAMS.environment] > MOST.environment || data[TEAMS.scene] > MOST.scene || data[TEAMS.single] > 1) return false;
  const { single, ours, foes } = readTeams(data);
  const right = (team: Uint8Array, needed: readonly number[]) => slots(team).every((raw, i) => isMon(raw) || (isEmptySlot(raw) && !needed.includes(i)));
  return right(ours, [0, EACH]) && right(foes, [0, single ? 1 : EACH]);
}

/** Un aviso o una orden de las que apunta el juego, con su cabecera. */
export interface Note {
  kind: number;
  battler: number;
  data: Uint8Array;
  raw: Uint8Array;
}
const sizeOf = (length: number) => RECORD.head + ((length + 3) & ~3);
/** Las que hay en esos bytes, o null si no cuadran. */
export function readNotes(bytes: Uint8Array): Note[] | null {
  const notes: Note[] = [];
  for (let at = 0; at < bytes.length;) {
    if (bytes.length - at < RECORD.head) return null;
    const length = bytes[at + RECORD.size] | (bytes[at + RECORD.size + 1] << 8);
    const raw = bytes.slice(at, at + sizeOf(length));
    if (raw.length < sizeOf(length)) return null;
    notes.push({ kind: raw[RECORD.kind], battler: raw[RECORD.battler], data: raw.subarray(RECORD.head, RECORD.head + length), raw });
    at += raw.length;
  }
  return notes;
}
/** Sin las que el juego ha cambiado por otra antes de que nadie las viera: en el otro se harían las dos. */
export function settleNotes(notes: readonly Note[]): Note[] {
  const settled: Note[] = [];
  for (const note of notes) {
    if (!(note.kind & KIND.again)) {
      settled.push(note);
      continue;
    }
    const before = settled.findLastIndex(({ kind, battler }) => (kind & ~KIND.alone) === KIND.order && battler === note.battler);
    const raw = note.raw.slice();
    raw[RECORD.kind] &= ~KIND.again;
    if (before >= 0) raw[RECORD.kind] |= settled.splice(before, 1)[0].kind & KIND.alone;
    settled.push(...readNotes(raw)!);
  }
  return settled;
}
/** Una llamada a una función del juego, para el del compañero, cuando haya acabado lo anterior. */
export function callNote(func: number, ...args: number[]): Uint8Array {
  const raw = new Uint8Array(RECORD.head + 16);
  raw[RECORD.kind] = KIND.call | KIND.alone;
  raw[RECORD.size] = 16;
  raw.set(new Uint8Array(Uint32Array.of(func | 1, args[0] ?? 0, args[1] ?? 0, args[2] ?? 0).buffer), RECORD.head);
  return raw;
}
/** Las órdenes que hay, lo más que ocupa una y cuántos combatientes. */
const LIMITS = { orders: 57, size: 0x200, battlers: 4 };
function isNote({ kind, battler, data, raw }: Note): boolean {
  const what = kind & ~KIND.alone;
  if (what === KIND.order) {
    // Si un ataque no le da a nadie en concreto, el juego deja en los demás el número que va detrás del último.
    const others = [raw[RECORD.attacker], raw[RECORD.target], raw[RECORD.effect]];
    return battler < LIMITS.battlers && others.every((b) => b <= LIMITS.battlers) && data.length > 0 && data.length <= LIMITS.size && data[0] < LIMITS.orders;
  }
  // Los avisos no son de nadie: ahí el juego lleva lo último que estaba mirando.
  return what === KIND.won || (what === KIND.gains && data.length === 8);
}
/** Lo que cabe en un paquete: una app admite 1500 bytes. */
const MOST_BYTES = 1400;
/** Las órdenes de este fotograma, repartidas en paquetes sin partir ninguna. */
export function orderPackets(notes: readonly Note[]): DuoPacket[] {
  const packets: DuoPacket[] = [];
  let [batch, size]: [Uint8Array[], number] = [[], 0];
  const close = () => {
    if (!size) return;
    const data = new Uint8Array(size);
    let at = 0;
    for (const raw of batch) {
      data.set(raw, at);
      at += raw.length;
    }
    packets.push({ from: 0, type: PACKET.orders, data });
    [batch, size] = [[], 0];
  };
  for (const { raw } of notes) {
    if (size + raw.length > MOST_BYTES) close();
    batch.push(raw);
    size += raw.length;
  }
  close();
  return packets;
}

/** De qué combatiente es, y lo que dice, tal como lo deja el juego. */
export const ANSWER_BYTES = 9;
export const answerPacket = (battler: number, data: Uint8Array): DuoPacket => ({ from: 1, type: PACKET.answer, data: Uint8Array.of(battler, ...data) });
export const readAnswer = (data: Uint8Array) => ({ battler: data[0], data: data.subarray(1) });
/** El que lleva el compañero en un combate en pareja. Entre jugadores, los del lado 1 son los impares. */
export const PARTNER = 2;

/** Cómo acaba, con los números del juego. Empatar es como perder; con unos salvajes, lo demás es que se ha huido o que se ha capturado a uno. */
export const OUTCOME = { won: 1, lost: 2, drawn: 3, ran: 4, caught: 7 } as const;
const LAST_OUTCOME = 10;
export const isLost = (outcome: number): boolean => outcome === OUTCOME.lost || outcome === OUTCOME.drawn;
export const endPacket = (outcome: number, prize: number): DuoPacket => ({
  from: 0,
  type: PACKET.end,
  data: new Uint8Array(Uint32Array.of(outcome, prize).buffer),
});
export const readEnd = (data: Uint8Array) => ({ outcome: data[0], prize: new DataView(data.buffer, data.byteOffset).getUint32(4, true) });
/** Entre jugadores: 1, gana el lado 0; 2, gana el otro; 3, empate. */
export const scorePacket = (outcome: number): DuoPacket => ({ from: 0, type: PACKET.score, data: Uint8Array.of(outcome) });
const isScore = (outcome: number): boolean => outcome >= OUTCOME.won && outcome <= OUTCOME.drawn;
export const caughtPacket = (mon: Uint8Array): DuoPacket => ({ from: 0, type: PACKET.caught, data: mon });
const MOST_MONEY = 999_999;

/** Si ese paquete de un combate en pareja se puede usar: lo manda otra persona, y el juego no comprueba nada. */
export function isSafe({ from, type, data }: DuoPacket): boolean {
  if (type === PACKET.hello) return (from === 0 || from === 1) && isHello(data);
  if (type === PACKET.ready) return from === 1 && data.length === 0;
  if (type === PACKET.answer) return from === 1 && data.length === ANSWER_BYTES && data[0] === PARTNER;
  if (from !== 0) return false;
  if (type === PACKET.teams) return isTeams(data);
  if (type === PACKET.speech) return isSpeech(data);
  if (type === PACKET.orders) return data.length > 0 && data.length <= MOST_BYTES && (readNotes(data)?.every(isNote) ?? false);
  if (type === PACKET.caught) return isMon(data);
  return type === PACKET.end && data.length === 8 && data[0] >= 1 && data[0] <= LAST_OUTCOME && readEnd(data).prize <= MOST_MONEY;
}

/** Lo mismo, de uno entre jugadores: no hay equipos ni capturas, y los combatientes del lado 1 son los impares. */
export function fitsVersus(packet: DuoPacket): boolean {
  const { from, type, data } = packet;
  if (type === PACKET.rival) return (from === 0 || from === 1) && isRival(data);
  if (type === PACKET.answer) return from === 1 && data.length === ANSWER_BYTES && (data[0] === 1 || data[0] === 3);
  if (type === PACKET.score) return from === 0 && data.length === 1 && isScore(data[0]);
  if (type === PACKET.end) return isSafe(packet) && isScore(data[0]) && readEnd(data).prize === 0;
  return (type === PACKET.ready || type === PACKET.orders) && isSafe(packet);
}

/** La clase de combate, y cómo la ve cada parte del juego que no tiene que saber que hay un compañero. */
export function flagsFor({ single, wild = false }: { single: boolean; wild?: boolean }) {
  const all = (wild ? 0 : FLAG.trainer) | FLAG.double | FLAG.multi | FLAG.partner | (single ? 0 : FLAG.twoTrainers);
  const without = (...bits: number[]) => all & ~bits.reduce((a, b) => a | b, 0);
  return {
    all,
    plain: without(FLAG.multi, FLAG.partner),
    alone: without(FLAG.multi, FLAG.partner, FLAG.double),
    shownIntro: without(FLAG.multi, FLAG.partner),
    shownOurs: without(FLAG.partner, FLAG.twoTrainers),
    shownRest: all,
  };
}
