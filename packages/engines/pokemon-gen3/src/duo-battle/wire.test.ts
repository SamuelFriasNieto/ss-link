import { type DuoPacket, encodePartyPk3, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { expect, test } from 'vitest';
import { FLAG, KIND, SPEECH } from './program';
import {
  answerPacket,
  callNote,
  endPacket,
  fitsVersus,
  flagsFor,
  helloPacket,
  isEmptySlot,
  isSafe,
  orderPackets,
  PACKET,
  readEnd,
  readHello,
  readNotes,
  readSpeech,
  readTeams,
  readRival,
  rivalPacket,
  scorePacket,
  settleNotes,
  speechPacket,
  TEAM,
  teamsPacket,
  OUTCOME,
} from './wire';

const mon = (pid: number) => encodePartyPk3(partyMon({ pid, species: 263, nickname: 'PRUEBA', level: 20, hp: 20, maxHp: 20 }));
const NAME = Uint8Array.of(0xbb, 0xbc, 0xff, 0, 0, 0, 0, 0);
const team = (...at: number[]) => {
  const raw = new Uint8Array(TEAM * PK3_PARTY_SIZE);
  at.forEach((i) => raw.set(mon(0x100 + i), i * PK3_PARTY_SIZE));
  return raw;
};
/** Una orden como la apunta el juego. */
const order = (battler: number, data: number[], { kind = KIND.order as number, attacker = 0, target = 0, absent = 0, effect = 0 } = {}) => {
  const raw = new Uint8Array(8 + ((data.length + 3) & ~3));
  raw.set([kind, battler, attacker, target, absent, effect, data.length & 0xff, data.length >> 8]);
  raw.set(data, 8);
  return raw;
};
const join = (...all: Uint8Array[]) => Uint8Array.from(all.flatMap((raw) => [...raw]));
const orders = (...all: Uint8Array[]): DuoPacket => ({ from: 0, type: PACKET.orders, data: join(...all) });
const but = (packet: DuoPacket, at: number, value: number): DuoPacket => {
  const data = packet.data.slice();
  data[at] = value;
  return { ...packet, data };
};

test('el saludo va y vuelve, con uno a tres Pokémon', () => {
  const hello = { name: NAME, girl: true, mons: [mon(1), mon(2)] };
  const packet = helloPacket(1, hello);
  expect([readHello(packet.data), isSafe(packet)]).toEqual([hello, true]);
  expect(isSafe(helloPacket(0, { ...hello, mons: [1, 2, 3, 4].map(mon) }))).toBe(false);
  expect(isSafe(helloPacket(0, { ...hello, mons: [] }))).toBe(false);
  expect(isSafe(helloPacket(0, { ...hello, name: new Uint8Array(8) }))).toBe(false); // sin final
  expect(isSafe(but(packet, 60, 0x55))).toBe(false); // no cuadra la suma
  expect(isSafe({ ...packet, data: packet.data.slice(0, -1) })).toBe(false);
});

test('los equipos van y vuelven, y a cada lado le hace falta quien salga', () => {
  const teams = { environment: 3, scene: 1, single: false, ours: team(0, 3, 4), foes: team(0, 3) };
  const packet = teamsPacket(teams);
  expect([readTeams(packet.data), isSafe(packet)]).toEqual([teams, true]);
  expect(isSafe(teamsPacket({ ...teams, ours: team(0, 1) }))).toBe(false);
  expect(isSafe(teamsPacket({ ...teams, foes: team(0, 1) }))).toBe(false);
  expect(isSafe(teamsPacket({ ...teams, single: true, foes: team(0, 1) }))).toBe(true);
  expect(isSafe(teamsPacket({ ...teams, environment: 10 }))).toBe(false);
  expect(isSafe({ ...packet, from: 1 })).toBe(false); // solo los manda el retado
});

test('un hueco vacío puede decir que no lleva carta', () => {
  const empty = new Uint8Array(PK3_PARTY_SIZE);
  empty[0x55] = 0xff;
  expect(isEmptySlot(empty)).toBe(true);
  empty[0x54] = 1;
  expect(isEmptySlot(empty)).toBe(false);
});

test('lo que dicen los entrenadores cabe en su sitio', () => {
  const texts = [Uint8Array.of(0xbb, 0xff), Uint8Array.of(0xff)];
  const packet = speechPacket(texts);
  expect([readSpeech(packet.data), isSafe(packet)]).toEqual([texts, true]);
  expect(isSafe(speechPacket([texts[0]]))).toBe(false);
  expect(isSafe(speechPacket([new Uint8Array(SPEECH.size).fill(0xbb), Uint8Array.of(0xff), Uint8Array.of(0xff)]))).toBe(false);
});

test('las órdenes se reparten en paquetes sin partir ninguna', () => {
  const big = Array.from({ length: 4 }, (_, i) => order(i, [16, ...new Array(499).fill(i)]));
  const packets = orderPackets(readNotes(join(...big))!);
  expect(packets.map(({ data }) => data.length)).toEqual([1016, 1016]);
  expect(packets.every(isSafe)).toBe(true);
  expect(packets.flatMap(({ data }) => readNotes(data)!.map(({ raw }) => raw))).toEqual(big);
  expect(readNotes(big[0].slice(0, -4))).toBeNull();
});

test('de una orden se comprueba todo lo que el juego usa como índice', () => {
  const ask = [18, 1, 2, 3];
  expect(isSafe(orders(order(2, ask)))).toBe(true);
  // Lo que el juego deja cuando un ataque no le da a nadie en concreto: el que va detrás del último.
  expect(isSafe(orders(order(2, ask, { attacker: 0, target: 4 })))).toBe(true);
  expect(isSafe(orders(order(4, ask)))).toBe(false);
  for (const who of [{ attacker: 5 }, { target: 5 }, { effect: 5 }]) expect(isSafe(orders(order(2, ask, who)))).toBe(false);
  expect(isSafe(orders(order(2, [57])))).toBe(false);
  expect(isSafe(orders(order(2, [])))).toBe(false);
  expect(isSafe(orders(order(7, new Array(8).fill(0), { kind: KIND.gains })))).toBe(true);
  expect(isSafe(orders(order(7, [], { kind: KIND.won })))).toBe(true);
  expect(isSafe(orders())).toBe(false);
});

test('nadie puede pedir que se llame a una función del juego', () => {
  expect(isSafe(orders(callNote(0x0800_0000)))).toBe(false);
});

test('si el juego cambia la orden del mismo fotograma, solo cuenta la última', () => {
  const notes = [order(1, [1], { kind: KIND.order | KIND.alone }), order(3, [2]), order(1, [3], { kind: KIND.order | KIND.again })].flatMap((raw) =>
    readNotes(raw)!,
  );
  expect(settleNotes(notes).map(({ kind, battler, data }) => [kind, battler, data[0]])).toEqual([
    [KIND.order, 3, 2],
    [KIND.order | KIND.alone, 1, 3],
  ]);
});

test('el final y las respuestas', () => {
  expect(readEnd(endPacket(OUTCOME.won, 4200).data)).toEqual({ outcome: OUTCOME.won, prize: 4200 });
  expect([endPacket(1, 999_999), endPacket(2, 1_000_000), endPacket(0, 0), endPacket(11, 0)].map(isSafe)).toEqual([true, false, false, false]);
  expect(isSafe(answerPacket(2, new Uint8Array(8)))).toBe(true);
  expect(isSafe(answerPacket(2, new Uint8Array(9)))).toBe(false);
  expect(isSafe(answerPacket(1, new Uint8Array(8)))).toBe(false); // ese no lo lleva el compañero
  expect(isSafe({ from: 1, type: PACKET.ready, data: new Uint8Array() })).toBe(true);
  expect(isSafe({ from: 0, type: 0x10, data: new Uint8Array(8) })).toBe(false);
});

test('la clase de combate, con uno y con dos entrenadores', () => {
  expect(flagsFor({ single: false }).all & FLAG.twoTrainers).toBeTruthy();
  expect(flagsFor({ single: true }).all & FLAG.twoTrainers).toBe(0);
  expect(flagsFor({ single: false }).plain).toBe(FLAG.trainer | FLAG.double | FLAG.twoTrainers);
  expect(flagsFor({ single: true }).alone).toBe(FLAG.trainer);
  const wild = flagsFor({ single: true, wild: true });
  expect([wild.all, wild.plain, wild.alone]).toEqual([FLAG.double | FLAG.multi | FLAG.partner, FLAG.double, 0]);
});

test('entre jugadores solo vale lo suyo', () => {
  const rival = { name: NAME, girl: true };
  expect([readRival(rivalPacket(1, rival).data), fitsVersus(rivalPacket(1, rival)), fitsVersus(rivalPacket(2, rival))]).toEqual([rival, true, false]);
  expect(fitsVersus(rivalPacket(0, { ...rival, name: new Uint8Array(8) }))).toBe(false); // sin final
  expect([0, 1, 2, 3, 4].map((battler) => fitsVersus(answerPacket(battler, new Uint8Array(8))))).toEqual([false, true, false, true, false]);
  expect([0, 1, 2, 3, 4].map((outcome) => fitsVersus(scorePacket(outcome)))).toEqual([false, true, true, true, false]);
  expect([endPacket(1, 0), endPacket(1, 500), endPacket(4, 0)].map(fitsVersus)).toEqual([true, false, false]);
  expect(fitsVersus(orders(order(1, [18])))).toBe(true);
  expect(
    [
      { from: 1, type: PACKET.ready, data: new Uint8Array() },
      { from: 0, type: PACKET.caught, data: mon(1) },
    ].map(fitsVersus),
  ).toEqual([true, false]);
  expect(fitsVersus(teamsPacket({ environment: 3, scene: 1, single: false, ours: team(0, 3), foes: team(0, 3) }))).toBe(false);
});
