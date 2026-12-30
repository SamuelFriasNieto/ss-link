import { encodePartyPk5, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { FIRST_ORDER, HEADER, LOG_ENTRY, ROW, ROW_SLOT, TO_ALL } from './program';
import {
  caughtPacket,
  type End,
  endPacket,
  helloPacket,
  isSafe,
  fitsVersus,
  prizePacket,
  readEnd,
  readHello,
  readOut,
  readScore,
  readSpent,
  readSync,
  type Score,
  scorePacket,
  spentPacket,
  sumGains,
  syncPacket,
  takeIn,
  targetOf,
} from './wire';

const bytes = (length: number, set: Record<number, number> = {}) =>
  Object.entries(set).reduce((b, [at, v]) => ((b[Number(at)] = v), b), new Uint8Array(length));
const packet = (type: number, data: Uint8Array, from = 0) => ({ from, type, data });
/** Un equipo con ese número de Pokémon, detrás de `before` bytes y con `after` al final. */
function party(count: number, before: number, after = 4): Uint8Array {
  const data = new Uint8Array(before + 8 + 6 * PK5_PARTY_SIZE + after);
  new DataView(data.buffer).setUint32(before, 6, true);
  new DataView(data.buffer).setUint32(before + 4, count, true);
  for (let i = 0; i < Math.min(count, 6); i++)
    data.set(
      encodePartyPk5(partyMon({ generation: 5, pid: 7 + i, species: 498, level: 20, nickname: 'Tepig', hp: 10, maxHp: 50 })),
      before + 8 + i * PK5_PARTY_SIZE,
    );
  return data;
}

describe('lo que llega del otro', () => {
  test('vale lo que manda el juego, cada orden con su tamaño', () => {
    for (const from of [0, 1])
      for (const [type, size] of [
        [0, 4],
        [3, 4],
        [5, 32],
      ])
        expect(isSafe(packet(type, bytes(size), from)), `orden ${type}`).toBe(true);
    expect(isSafe(packet(0, bytes(8)))).toBe(false);
    expect(isSafe(packet(9, bytes(4)))).toBe(false);
    expect(isSafe(packet(0, bytes(4), 2))).toBe(false);
  });

  test('un equipo, con todos sus Pokémon enteros; el de un rival va detrás de su puesto', () => {
    expect(isSafe(packet(2, party(2, 0), 1))).toBe(true);
    expect(isSafe(packet(4, party(6, 4)))).toBe(true);
    for (const count of [0, 7]) expect(isSafe(packet(2, party(count, 0)))).toBe(false);
    const broken = party(2, 0);
    broken[8 + PK5_PARTY_SIZE + 0x20] ^= 1;
    expect(isSafe(packet(2, broken))).toBe(false);
  });

  test('un capturado llega entero, y solo de quien decide', () => {
    const mon = party(1, 0).slice(8, 8 + PK5_PARTY_SIZE);
    const sent = caughtPacket(mon);
    expect([isSafe(sent), isSafe({ ...sent, from: 1 }), isSafe({ ...sent, data: mon.slice(1) }), isSafe({ ...sent, data: bytes(PK5_PARTY_SIZE) })]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  test('lo que se gasta es una Ball, y lo dice quien decide', () => {
    for (const ball of [1, 4, 16, 492, 500, 576]) expect([isSafe(spentPacket(ball)), readSpent(spentPacket(ball).data)], `${ball}`).toEqual([true, ball]);
    for (const other of [0, 17, 50, 491, 501, 577]) expect(isSafe(spentPacket(other)), `${other}`).toBe(false);
    expect([isSafe({ ...spentPacket(4), from: 1 }), isSafe({ ...spentPacket(4), data: bytes(3) })]).toEqual([false, false]);
  });

  test('solo quien decide manda los rivales y lo que hay que hacer', () => {
    for (const [type, data] of [
      [1, bytes(32)],
      [4, party(1, 4)],
      [6, bytes(108)],
      [0x27, bytes(12)],
    ] as const)
      expect([isSafe(packet(type, data)), isSafe(packet(type, data, 1))], `orden ${type}`).toEqual([true, false]);
    expect(isSafe(packet(0x18, bytes(4), 1))).toBe(true);
    expect(isSafe(packet(0x18, bytes(0), 1))).toBe(false);
    expect(isSafe(packet(0x18, bytes(1025), 1))).toBe(false);
  });

  test('lo de antes de los turnos es siempre para los dos', () => {
    expect(isSafe(packet(0x10, bytes(4)))).toBe(false);
    expect(isSafe(packet(0x37, bytes(4)))).toBe(false);
  });

  test('los de ss-link, con su tamaño y datos con sentido', () => {
    expect(isSafe(helloPacket(1, { share: 0x8000, cap: 14, scene: bytes(20) }))).toBe(true);
    expect(isSafe(helloPacket(1, { share: 0x8000, cap: 101, scene: bytes(20) }))).toBe(false);
    expect(isSafe(helloPacket(1, { share: 0x10001, cap: 14, scene: bytes(20) }))).toBe(false);
    expect(isSafe(syncPacket(1, 0x201))).toBe(true);
    expect([isSafe(prizePacket(5760)), isSafe({ ...prizePacket(5760), from: 0 }), isSafe(prizePacket(300_000))]).toEqual([true, false, false]);
    const end = endPacket({ won: true, gains: [] });
    expect([isSafe(end), isSafe({ ...end, from: 1 })]).toEqual([true, false]);
  });
});

describe('en un reto entre jugadores', () => {
  const gains = Array.from({ length: 6 }, (_, i) => ({ exp: 70_000 * i, evs: [i, 0, 0, 300, 0, 6] }));

  test('cómo va, de quien decide: el resultado del otro, si ya lo hay, y lo que lleva ganado', () => {
    for (const result of [null, 'won', 'lost', 'draw'] as const) {
      const score: Score = { result, gains };
      const sent = scorePacket(score);
      expect(readScore(sent.data)).toEqual(score);
      expect([fitsVersus(sent), fitsVersus({ ...sent, from: 1 }), fitsVersus({ ...sent, data: sent.data.slice(1) })]).toEqual([true, false, false]);
    }
    const odd = scorePacket({ result: null, gains });
    odd.data[0] = 4;
    expect(fitsVersus(odd)).toBe(false);
  });

  test('vale lo del juego y nada de los rivales, los premios ni las capturas; y en pareja, no vale lo de un reto', () => {
    const hello = helloPacket(1, { share: 0, cap: 0, scene: bytes(20) });
    for (const p of [packet(0, bytes(4)), packet(2, party(2, 0), 1), packet(0x18, bytes(4), 1), syncPacket(1, 1), hello])
      expect(fitsVersus(p), `${p.type}`).toBe(true);
    const mon = party(1, 0).slice(8, 8 + PK5_PARTY_SIZE);
    for (const p of [packet(4, party(1, 4)), packet(6, bytes(108)), prizePacket(1), caughtPacket(mon), spentPacket(4), endPacket({ won: true, gains: [] })]) {
      expect([isSafe(p), fitsVersus(p)], `${p.type}`).toEqual([true, false]);
    }
    expect(fitsVersus(packet(0, bytes(8)))).toBe(false);
    expect(isSafe(scorePacket({ result: 'won', gains }))).toBe(false);
  });

  test('lo ganado por cada puesto, de lo apuntado', () => {
    const log = new Uint8Array(2 * LOG_ENTRY);
    const v = new DataView(log.buffer);
    v.setUint32(LOG_ENTRY, 1, true);
    v.setUint32(4, 30, true);
    v.setUint32(LOG_ENTRY + 4, 50, true);
    log[LOG_ENTRY + 4 + ROW_SLOT] = 6 + 2;
    expect([sumGains(log, 2, 0, LOG_ENTRY, ROW)[0].exp, sumGains(log, 2, 1, LOG_ENTRY, ROW)[2].exp]).toEqual([30, 50]);
  });
});

test('los de ss-link se leen como se escribieron', () => {
  const hello = { share: 0x8000, cap: 14, scene: Uint8Array.from({ length: 20 }, (_, i) => i) };
  expect(readHello(helloPacket(1, hello).data)).toEqual(hello);
  expect(readSync(syncPacket(0, 0x3412).data)).toBe(0x3412);
  const end: End = { won: true, gains: Array.from({ length: 6 }, (_, i) => ({ exp: 70_000 * i, evs: [i, 0, 0, 300, 0, 6] })) };
  expect(readEnd(endPacket(end).data)).toEqual(end);
});

describe('las colas del juego', () => {
  const entry = (who: number, order: number, data: number[]) => [
    who,
    0,
    order & 0xff,
    order >> 8,
    data.length,
    0,
    0,
    0,
    ...data,
    ...Array((4 - (data.length % 4)) % 4).fill(0),
  ];

  test('de salida: cada mensaje, con quién lo manda y para quién es', () => {
    const queue = Uint8Array.from([...entry(TO_ALL, FIRST_ORDER + 5, [1, 2, 3]), ...entry(1, FIRST_ORDER + 7, [4])]);
    const packets = readOut(queue, 0)!;
    expect(packets).toEqual([packet(5, Uint8Array.of(1, 2, 3)), packet(0x27, Uint8Array.of(4))]);
    expect(packets.map((p) => targetOf(p.type))).toEqual([null, 1]);
    expect(readOut(queue.subarray(0, queue.length - 4), 0)).toBeNull();
    expect(readOut(Uint8Array.from(entry(TO_ALL, 5, [1])), 0)).toBeNull();
  });

  test('de entrada: los que caben, y los demás esperan', () => {
    const packets = [packet(5, Uint8Array.of(1, 2, 3), 1), packet(0x18, Uint8Array.of(9))];
    expect([...takeIn(packets, HEADER * 2 + 4)]).toEqual(entry(1, FIRST_ORDER + 5, [1, 2, 3]));
    expect([...takeIn(packets, 64)]).toEqual(entry(0, FIRST_ORDER + 8, [9]));
    expect(packets).toEqual([]);
  });
});

test('lo ganado se suma por jugador y por Pokémon, esté en el sitio que esté', () => {
  const log = new Uint8Array(LOG_ENTRY * 3);
  const dv = new DataView(log.buffer);
  [
    [0, 100, 1],
    [2, 50, 13],
    [0, 11, 3],
  ].forEach(([who, exp, slot], i) => {
    dv.setUint32(i * LOG_ENTRY, who, true);
    dv.setUint32(i * LOG_ENTRY + 4 + ROW, exp, true);
    log[i * LOG_ENTRY + 4 + ROW + 5 + 3] = 2;
    log[i * LOG_ENTRY + 4 + ROW + ROW_SLOT] = slot;
  });
  const nothing = { exp: 0, evs: [0, 0, 0, 0, 0, 0] };
  expect(sumGains(log, 3, 0, LOG_ENTRY, ROW)).toEqual([
    nothing,
    { exp: 100, evs: [0, 0, 0, 2, 0, 0] },
    nothing,
    { exp: 11, evs: [0, 0, 0, 2, 0, 0] },
    nothing,
    nothing,
  ]);
  expect(sumGains(log, 3, 2, LOG_ENTRY, ROW)[1].exp).toBe(50);
  expect(sumGains(log, 1, 2, LOG_ENTRY, ROW)[1].exp).toBe(0);
});
