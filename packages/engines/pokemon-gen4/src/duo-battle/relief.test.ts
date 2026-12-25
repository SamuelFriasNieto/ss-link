import { describe, expect, test } from 'vitest';
import { Relief } from './relief';
import { type GamePacket, PACKET } from './wire';

const order = (battler: number, what: number, slot = 0): GamePacket => {
  const data = new Uint8Array(28);
  [data[0], data[1], data[2], data[4], data[16]] = [1, battler, 24, what, slot];
  return { from: 0, type: PACKET.action, data };
};
/** Uno de los equipos que manda el retado al empezar. */
const team = (type: number, count: number): GamePacket => {
  const data = new Uint8Array(1424);
  data[4] = count;
  return { from: 0, type, data };
};
const show = (battler: number, slot = 0) => order(battler, 4, slot);
const faint = (battler: number) => order(battler, 26);
/** Lo que se mueve tras cada orden, sin las que no mueven nada. */
const moves = (sizes: [number, number], ...orders: GamePacket[]) => {
  const relief = new Relief();
  return [team(31, sizes[0]), team(32, sizes[1]), ...orders].flatMap((o) => relief.see(o) ?? []);
};
/** Los tres del lado 3 caen, uno detrás de otro. */
const emptied = [show(1), show(3), faint(3), show(3, 1), faint(3), show(3, 2), faint(3)];

describe('un entrenador solo, con el equipo repartido entre los dos lados', () => {
  test('cuando un lado se queda sin nadie, pasa el primero que espera en el otro', () => {
    expect(moves([3, 3], ...emptied)).toEqual([{ from: 1, slot: 1, to: 3, at: 0, how: 'swap' }]);
  });

  test('vale para los dos lados', () => {
    expect(moves([2, 2], show(1), show(3), faint(1), show(1, 1), faint(1))).toEqual([{ from: 3, slot: 1, to: 1, at: 0, how: 'swap' }]);
  });

  test('mientras a ese lado le quede alguien, no pasa nadie', () => {
    expect(moves([3, 3], ...emptied.slice(0, -1))).toEqual([]);
  });

  test('no pasa el que está en el campo, ni uno debilitado', () => {
    expect(moves([1, 2], show(1), show(3), faint(3), show(3, 1), faint(3))).toEqual([]);
    expect(moves([2, 2], show(1), show(3), faint(1), show(1, 1), faint(3), show(3, 1), faint(3))).toEqual([]);
  });

  test('sigue pasando mientras quede alguien, sin contar al que ya se fue', () => {
    expect(moves([3, 3], ...emptied, show(3, 0), faint(3), show(3, 1), faint(3))).toEqual([
      { from: 1, slot: 1, to: 3, at: 0, how: 'swap' },
      { from: 1, slot: 2, to: 3, at: 1, how: 'swap' },
    ]);
  });

  test('si caen los dos a la vez y solo queda uno, se queda donde está', () => {
    // El del lado 1 cae primero y el que espera es suyo.
    expect(moves([2, 1], show(1), show(3), faint(1), faint(3))).toEqual([]);
    // El del lado 3 cae primero: le toca a él, y no vuelve al lado 1.
    expect(moves([2, 1], show(1), show(3), faint(3), faint(1))).toHaveLength(1);
  });

  test('si caen los dos a la vez y quedan dos, uno para cada lado', () => {
    expect(moves([3, 1], show(1), show(3), faint(1), faint(3))).toEqual([{ from: 1, slot: 1, to: 3, at: 1, how: 'add' }]);
  });

  test('un lado de uno: se añade al final, porque el juego no saca otra vez al hueco del que ha caído', () => {
    expect(moves([2, 1], show(1), show(3), faint(3))).toEqual([{ from: 1, slot: 1, to: 3, at: 1, how: 'add' }]);
    // Ya son dos en su lado: el siguiente ocupa el sitio del primero que cayó.
    expect(moves([4, 1], show(1), show(3), faint(3), show(3, 1), faint(3))[1]).toEqual({ from: 1, slot: 2, to: 3, at: 0, how: 'swap' });
  });

  test('lo que manda el compañero no cuenta', () => {
    expect(moves([3, 3], ...emptied.slice(0, -1), { ...faint(3), from: 1 })).toEqual([]);
  });
});
