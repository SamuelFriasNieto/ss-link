import { type DuoPacket, emptyPk6, PK6_PARTY_SIZE } from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import {
  caughtPacket,
  endPacket,
  fillIn,
  fitsVersus,
  HEADER,
  helloPacket,
  isSafe,
  readOut,
  readScore,
  readSync,
  readWild,
  SCENE_SIZE,
  scorePacket,
  SITUATION_SIZE,
  syncPacket,
  targetOf,
  throwerIn,
  TO_ALL,
  wildPacket,
} from './wire';

const packet = (type: number, data: Uint8Array, from = 0): DuoPacket => ({ from, type, data });
/** Un equipo con ese número de Pokémon, detrás de `before` bytes. */
function party(count: number, before = 0, seat = 1): Uint8Array {
  const data = new Uint8Array(before + 6 * PK6_PARTY_SIZE);
  if (before) data[0] = seat;
  for (let i = 0; i < 6; i++) data.set(i < count ? rawPk6() : emptyPk6(), before + i * PK6_PARTY_SIZE);
  return data;
}

describe('lo que llega del otro', () => {
  test('vale lo que manda el juego, cada orden con su tamaño', () => {
    for (const from of [0, 1])
      for (const [type, size] of [
        [1, 4],
        [5, 368],
      ])
        expect(isSafe(packet(type, new Uint8Array(size), from)), `orden ${type}`).toBe(true);
    for (const bad of [
      packet(1, new Uint8Array(8)),
      packet(0, new Uint8Array(4)),
      packet(9, new Uint8Array(4)),
      packet(1, new Uint8Array(4), 2),
      packet(1.5, new Uint8Array(4)),
      packet(0x31, new Uint8Array(4)),
    ])
      expect(isSafe(bad)).toBe(false);
  });

  test('un equipo, con todos sus Pokémon enteros y delante; el de un rival va detrás de su puesto y puede ir vacío', () => {
    expect([1, 6].map((n) => isSafe(packet(3, party(n), 1)))).toEqual([true, true]);
    expect(isSafe(packet(3, party(0)))).toBe(false);
    expect([party(2, 4), party(0, 4, 3), party(2, 4, 2)].map((data) => isSafe(packet(4, data)))).toEqual([true, true, false]);
    const broken = party(2);
    broken[PK6_PARTY_SIZE + 0x20] ^= 1;
    expect(isSafe(packet(3, broken))).toBe(false);
    const gap = party(2);
    gap.set(emptyPk6(), 0);
    expect(isSafe(packet(3, gap))).toBe(false);
  });

  test('solo quien decide manda los rivales, lo que hay que hacer y cómo ha acabado', () => {
    for (const [type, data] of [
      [2, new Uint8Array(24)],
      [4, party(1, 4)],
      [6, new Uint8Array(192)],
      [0x27, new Uint8Array(12)],
    ] as const)
      expect([isSafe(packet(type, data)), isSafe(packet(type, data, 1))], `orden ${type}`).toEqual([true, false]);
    expect([endPacket(true), { ...endPacket(true), from: 1 }, packet(0xf1, Uint8Array.of(2))].map(isSafe)).toEqual([true, false, false]);
  });

  test('lo de un turno puede ir a uno solo, y nunca vacío ni enorme; lo demás va a los dos', () => {
    expect([1, 148, 0, 1025].map((size) => isSafe(packet(0x18, new Uint8Array(size), 1)))).toEqual([true, true, false, false]);
    expect(isSafe(packet(0x11, new Uint8Array(4)))).toBe(false);
    expect([0x07, 0x17, 0x27].map(targetOf)).toEqual([null, 0, 1]);
  });

  test('en un reto entre jugadores, lo mismo sin rivales ni salvajes, y cómo ha quedado el lado 1', () => {
    const scores = (['won', 'lost', 'draw'] as const).map(scorePacket);
    expect(scores.map((p) => [fitsVersus(p), isSafe(p), readScore(p.data)])).toEqual([
      [true, false, 'won'],
      [true, false, 'lost'],
      [true, false, 'draw'],
    ]);
    expect([{ ...scores[0], from: 1 }, packet(0xf4, Uint8Array.of(3)), packet(0xf4, new Uint8Array(2))].map(fitsVersus)).toEqual([false, false, false]);
    expect([endPacket(true), packet(4, party(1, 4)), packet(6, new Uint8Array(192)), caughtPacket(rawPk6())].map(fitsVersus)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect([syncPacket(1, 3), helloPacket(1, new Uint8Array(SCENE_SIZE)), packet(3, party(2), 1), packet(0x18, new Uint8Array(4), 1)].map(fitsVersus)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  test('lo de ss-link', () => {
    expect(
      [syncPacket(1, 3), helloPacket(1, new Uint8Array(SCENE_SIZE)), helloPacket(0, new Uint8Array(3)), packet(0x40, new Uint8Array(3))].map(isSafe),
    ).toEqual([true, true, false, false]);
    expect(readSync(syncPacket(1, 70_000).data)).toBe(70_000);
  });
});

describe('los salvajes (ADR 0050)', () => {
  const met = {
    situation: Uint8Array.from({ length: SITUATION_SIZE }, (_, i) => i),
    marks: 0x8000_0020,
    sure: true,
    power: 5,
    hour: 3,
    caught: 612,
    had: [false, true] as [boolean, boolean],
  };

  test('lo que decide una captura en el juego del retado va y vuelve entero', () => {
    const packet = wildPacket(met);
    expect([isSafe(packet), readWild(packet.data)]).toEqual([true, met]);
  });

  test('solo lo manda el retado, y con números que el juego admite', () => {
    const odds = (change: Partial<typeof met>) => isSafe(wildPacket({ ...met, ...change }));
    expect([odds({ power: 0x40 }), odds({ power: 0x41 }), odds({ hour: 5 }), odds({ caught: 721 }), odds({ caught: 722 })]).toEqual([
      true,
      false,
      false,
      true,
      false,
    ]);
    const { data } = wildPacket(met);
    expect([packet(0xf2, data, 1), packet(0xf2, data.slice(1)), packet(0xf2, data.with(44, 2)), packet(0xf2, data.with(47, 4))].map(isSafe)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  test('lo capturado, entero y del retado', () => {
    expect([caughtPacket(rawPk6()), { ...caughtPacket(rawPk6()), from: 1 }, caughtPacket(emptyPk6()), packet(0xf3, rawPk6().slice(1))].map(isSafe)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  test('quién ha lanzado la última Ball, en lo que el juego manda ver', () => {
    const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16));
    // Los dos, de un combate de verdad.
    const [mine, theirs] = [0, 2].map((seat) => `6900220000000${seat}00000004ffff0000004f008c2100000004005009001b0600`);
    expect([`08002000${mine}`, `08002000${theirs}`, `08004000${mine}${theirs}`].map((turn) => throwerIn(bytes(turn)))).toEqual([0, 2, 2]);
    expect(['03002000', `03002000${mine}`, `08002000${mine.replace('4f008c', '4f008d')}`, '08'].map((turn) => throwerIn(bytes(turn)))).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('las colas del juego', () => {
  const entry = (to: number, order: number, data: number[], used = 0) => {
    const out = new Uint8Array(HEADER + ((data.length + 3) & ~3));
    out.set(new Uint8Array(Uint32Array.of(to, order, data.length, used).buffer));
    out.set(data, HEADER);
    return out;
  };
  const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));

  test('la de salida: a los dos o a uno', () => {
    expect(readOut(join(entry(TO_ALL, 1, [1, 2, 3, 4, 5]), entry(2, 7, [9])), 0)).toEqual([
      packet(1, Uint8Array.of(1, 2, 3, 4, 5)),
      packet(0x27, Uint8Array.of(9)),
    ]);
  });
  test('la de salida, si no cuadra, no vale', () => {
    for (const bad of [entry(TO_ALL, 9, [1]), entry(3, 7, [1]), entry(TO_ALL, 1, [1, 2]).slice(0, HEADER), new Uint8Array(5)])
      expect(readOut(bad, 0)).toBeNull();
  });
  test('la de entrada: conserva lo que el juego no ha cogido y añade lo que cabe', () => {
    const [read, waiting] = [entry(0, 1, [1], 1), entry(1, 5, [2])];
    const packets = [packet(0x17, Uint8Array.of(3)), packet(0x17, new Uint8Array(100))];
    expect(fillIn(join(read, waiting), packets, 60)).toEqual(join(waiting, entry(0, 7, [3])));
    expect(packets).toHaveLength(1);
  });
});
