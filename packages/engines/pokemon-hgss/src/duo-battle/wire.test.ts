import { describe, expect, test } from 'vitest';
import { IN_ROOM } from './program';
import { type GamePacket, isBattlePacket, readOut, takeIn } from './wire';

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
    const inbox = [packet(23, [1, 2, 3], 1), packet(24, [9, 9, 9, 9])];
    expect([...takeIn(inbox, ALL).bytes]).toEqual([1, 0, 23, 0, 3, 0, 0, 0, 1, 2, 3, 0, 0, 0, 24, 0, 4, 0, 0, 0, 9, 9, 9, 9]);
    expect(inbox).toEqual([]);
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

test('solo pasan los tipos de un combate', () => {
  expect([16, 17, 18, 22, 23, 33].every(isBattlePacket)).toBe(true);
  expect([0, 3, 15, 19, 21, 34, 62, 70000].some(isBattlePacket)).toBe(false);
});
