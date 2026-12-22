import { expect, test } from 'vitest';
import { packetsSent, Stall } from './stall';

test('un combate está parado cuando pasa el límite sin paquetes nuevos', () => {
  const stall = new Stall(100);
  expect(stall.stuck(0, 1000)).toBe(false); // empieza a contar aquí, no en el fotograma 0
  expect(stall.stuck(5, 1090)).toBe(false);
  expect(stall.stuck(5, 1190)).toBe(false);
  expect(stall.stuck(5, 1191)).toBe(true);
  expect(stall.stuck(6, 1300)).toBe(false);
});

test('solo cuentan los paquetes nuevos del combate: ni los repetidos, ni las confirmaciones, ni otros mensajes', () => {
  const p = [[0, 1, '']];
  expect(packetsSent(0, 'friend-panel.battle', { t: 'data', n: 3, p })).toBe(4);
  expect(packetsSent(4, 'friend-panel.battle', { t: 'data', n: 1, p })).toBe(4);
  expect(packetsSent(4, 'friend-panel.battle', { t: 'data', n: 4, p: [] })).toBe(4);
  expect(packetsSent(4, 'friend-panel.battle', { t: 'ready' })).toBe(4);
  expect(packetsSent(4, 'friend-panel.state', { t: 'data', n: 9, p })).toBe(4);
});
