import { encodePartyPk4 } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { IN_ROOM } from './program';
import { type GamePacket, isSafe, PACKET, readOut, takeIn } from './wire';

const packet = (type: number, data: number[] = [], from = 0): GamePacket => ({ from, type, data: Uint8Array.from(data) });
const ALL = { commands: true, battlers: true };

test('lee lo que el juego ha apuntado, con su remitente', () => {
  const bytes = Uint8Array.of(23, 0, 5, 0, 1, 2, 3, 4, 5, 0, 0, 0, 17, 0, 0, 0);
  expect(readOut(bytes, 1)).toEqual([packet(23, [1, 2, 3, 4, 5], 1), packet(17, [], 1)]);
});

test.each([[Uint8Array.of(23, 0, 9, 0, 1, 2, 3, 4)], [Uint8Array.of(23, 0)]])('una cola cortada no se aprovecha a medias', (bytes) => {
  expect(readOut(bytes, 0)).toBeNull();
});

describe('lo que se le entrega', () => {
  test('cada paquete con quién, tipo y tamaño, y en múltiplos de 4', () => {
    const inbox = [packet(23, [1, 2, 3], 1), packet(25, [9, 9, 9, 9])];
    expect([...takeIn(inbox, ALL).bytes]).toEqual([1, 0, 23, 0, 3, 0, 0, 0, 1, 2, 3, 0, 0, 0, 25, 0, 4, 0, 0, 0, 9, 9, 9, 9]);
    expect(inbox).toEqual([]);
  });

  // Perla Europa dice 0x110 y Diamante España 0x120: el juego le daría el combate al compañero (#276).
  test('la versión del combate llega igual de los dos, para que lo lleve siempre el retado', () => {
    const inbox = [packet(24, [0x10, 1, 0, 0]), packet(24, [0x20, 1, 0, 0], 1)];
    expect([...takeIn(inbox, ALL).bytes]).toEqual([0, 0, 24, 0, 4, 0, 0, 0, 0, 0, 0, 0, 1, 0, 24, 0, 4, 0, 0, 0, 0, 0, 0, 0]);
  });

  test('los del combate esperan a que el juego esté listo, y nada se adelanta a los que esperan', () => {
    const inbox = [packet(16), packet(24), packet(17)];
    takeIn(inbox, { commands: false, battlers: false });
    expect(inbox.map((p) => p.type)).toEqual([24, 17]);
    const turns = [packet(33), packet(23), packet(16)];
    takeIn(turns, { commands: true, battlers: false });
    expect(turns.map((p) => p.type)).toEqual([23, 16]);
  });

  test('tras un «todos han llegado», el juego tiene que verlo antes del siguiente', () => {
    const inbox = [packet(18), packet(17), packet(18), packet(17)];
    expect(takeIn(inbox, ALL).pause).toBe(true);
    expect(inbox).toHaveLength(2);
  });

  test('lo que no cabe se queda para la próxima', () => {
    const big = new Array<number>(IN_ROOM / 2).fill(1);
    const inbox = [packet(27, big), packet(27, big)];
    expect(takeIn(inbox, ALL).bytes.length).toBeLessThanOrEqual(IN_ROOM);
    expect(inbox).toHaveLength(1);
  });
});

describe('lo que llega de otro jugador', () => {
  const party = (...mons: Uint8Array[]) => {
    const data = new Uint8Array(1424);
    new DataView(data.buffer).setUint32(0, 6, true);
    new DataView(data.buffer).setUint32(4, mons.length, true);
    mons.forEach((raw, i) => data.set(raw, 8 + i * 236));
    return data;
  };
  const mon = encodePartyPk4(partyMon({ pid: 9, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 }));

  test.each([
    ['he llegado', packet(16, [0x32])],
    ['ha llegado tal jugador', packet(18, [1, 0x32])],
    ['el final del combate, dicho por el retado', packet(22)],
    ['una orden', packet(23, [1, 2, 4, 0, 14, 0, 0, 0])],
    ['un equipo', { from: 1, type: 27, data: party(mon, mon) }],
  ])('%s pasa', (_what, p) => {
    expect(isSafe(p)).toBe(true);
  });

  test.each([
    ['un tipo que no es de un combate', packet(62, [1])],
    ['el final del combate, dicho por el compañero', packet(22, [], 1)],
    ['más largo de lo que cabe', packet(16, [1, 2])],
    ['un jugador que no existe', packet(18, [2, 0x32])],
    ['de alguien que no es ninguno de los dos', packet(16, [1], 2)],
    ['una orden que miente sobre su tamaño', packet(23, [1, 2, 9, 0, 14, 0, 0, 0])],
    ['una orden para un Pokémon que no existe', packet(23, [1, 4, 1, 0, 14])],
    ['una orden vacía', packet(23, [1, 2, 0, 0])],
    ['un equipo vacío', { from: 1, type: 27, data: party() }],
    ['un equipo con un Pokémon estropeado', { from: 1, type: 31, data: party(mon, new Uint8Array(236).fill(7)) }],
  ])('%s no llega al juego', (_what, p) => {
    expect(isSafe(p)).toBe(false);
  });
});

describe('lo capturado por el compañero (ADR 0050)', () => {
  const caught = encodePartyPk4(partyMon({ pid: 7, species: 16, nickname: 'PIDGEY', level: 3, hp: 15, maxHp: 15 }));
  test('solo lo manda el retado, y es un Pokémon entero', () => {
    expect(isSafe({ from: 0, type: PACKET.caught, data: caught })).toBe(true);
    expect(isSafe({ from: 1, type: PACKET.caught, data: caught })).toBe(false);
    expect(isSafe({ from: 0, type: PACKET.caught, data: caught.slice(1) })).toBe(false);
    expect(isSafe({ from: 0, type: PACKET.caught, data: new Uint8Array(caught.length).fill(0x33) })).toBe(false);
    expect(
      isSafe({
        from: 0,
        type: PACKET.caught,
        data: encodePartyPk4(partyMon({ pid: 8, species: 16, nickname: 'HUEVO', level: 1, hp: 10, maxHp: 10, egg: true })),
      }),
    ).toBe(false);
  });

  test('nunca llega al juego', () => {
    const inbox: GamePacket[] = [{ from: 0, type: PACKET.caught, data: caught }];
    expect(takeIn(inbox, { commands: true, battlers: true }).bytes.length).toBe(0);
  });
});

test.each([PACKET.ball, PACKET.ballBack])('las Balls del compañero (%i): solo del retado, y un objeto', (type) => {
  expect(isSafe({ from: 0, type, data: Uint8Array.of(4, 0) })).toBe(true);
  expect(isSafe({ from: 1, type, data: Uint8Array.of(4, 0) })).toBe(false);
  expect(isSafe({ from: 0, type, data: Uint8Array.of(4) })).toBe(false);
  expect(isSafe({ from: 0, type, data: Uint8Array.of(0, 0) })).toBe(false);
});
