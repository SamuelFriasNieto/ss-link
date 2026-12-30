import { describe, expect, test } from 'vitest';
import { StandIn } from './stand-in';
import { type GamePacket, PACKET } from './wire';

const p = (from: number, type: number, ...data: number[]): GamePacket => ({ from, type, data: Uint8Array.from(data) });
const order = (battler: number, what: number) => p(0, PACKET.action, 1, battler, 4, 0, what, 0, 0, 0);
const received = (battler: number, what: number) => p(1, PACKET.action, 2, battler, 4, 0, what, 1, 0, 0);
const answer = (battler: number, value: number) => p(1, PACKET.action, 0, battler, 4, 0, value, 0, 0, 0);
const after = (...packets: GamePacket[]) => {
  const s = new StandIn();
  packets.forEach((x) => s.see(x));
  return s;
};
const slot = () => 2;

describe('se ha ido el compañero', () => {
  test('si ya había llegado a donde hay que esperar, no llega otra vez', () => {
    expect(after(p(1, PACKET.arrived, 0x35)).answers(slot)).toEqual([]);
    expect(after(p(1, PACKET.arrived, 0x35), p(0, PACKET.arrived, 0x35)).answers(slot)).toEqual([]);
    expect(after(p(0, PACKET.arrived, 0x35), p(1, PACKET.arrived, 0x35), p(0, PACKET.all, 0x35)).answers(slot)).toEqual([]);
  });

  test('a cada orden sin contestar se le dice que ha llegado', () => {
    expect(after(order(0, 3), order(1, 3), received(0, 3)).answers(slot)).toEqual([received(1, 3)]);
  });

  test.each([
    ['luchar', 14, 1],
    ['el primer movimiento', 15, 1],
    ['contra el primer rival', 16, 2],
    ['y sacar al que siga en pie', 18, 3],
  ])('por su Pokémon se elige %s, y la respuesta va antes que el «recibido»', (_what, ask, value) => {
    expect(after(order(2, ask)).answers(slot)).toEqual([answer(2, value), received(2, ask)]);
  });

  test('por los del retado no se elige nada: lo hace él', () => {
    expect(after(order(0, 14)).answers(slot)).toEqual([received(0, 14)]);
  });

  test('si ya había elegido, vale lo suyo', () => {
    expect(after(order(2, 14), answer(2, 4)).answers(slot)).toEqual([received(2, 14)]);
  });

  test('cada cosa se contesta una sola vez', () => {
    const s = after(order(2, 14));
    s.answers(slot);
    expect(s.answers(slot)).toEqual([]);
  });

  test('si se va al empezar, se presenta con una copia del retado, y llega a donde hay que esperar', () => {
    const s = after(p(0, 27, 7, 7), p(1, 24, 5), p(0, 24, 4), p(0, 29, 1), p(0, PACKET.arrived, 0x35));
    expect(s.answers(slot)).toEqual([p(1, 27, 7, 7), p(1, PACKET.arrived, 0x35)]);
  });
});
