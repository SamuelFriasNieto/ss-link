import { describe, expect, test } from 'vitest';
import { news, packetsSent, sight, Stall } from './stall';

test('un combate está parado cuando pasa el límite sin nada nuevo', () => {
  const stall = new Stall();
  expect(stall.stuck('0', 1000, 100)).toBe(false); // empieza a contar aquí, no en el fotograma 0
  expect(stall.stuck('5', 1090, 100)).toBe(false);
  expect(stall.stuck('5', 1190, 100)).toBe(false);
  expect(stall.stuck('5', 1191, 100)).toBe(true);
  expect(stall.stuck('6', 1300, 100)).toBe(false);
});

test('solo cuentan los paquetes nuevos del combate: ni los repetidos, ni las confirmaciones, ni otros mensajes', () => {
  const p = [[0, 1, '']];
  expect(packetsSent(0, 'friend-panel.battle', { t: 'data', n: 3, p })).toBe(4);
  expect(packetsSent(4, 'friend-panel.battle', { t: 'data', n: 1, p })).toBe(4);
  expect(packetsSent(4, 'friend-panel.battle', { t: 'data', n: 4, p: [] })).toBe(4);
  expect(packetsSent(4, 'friend-panel.battle', { t: 'ready' })).toBe(4);
  expect(packetsSent(4, 'friend-panel.state', { t: 'data', n: 9, p })).toBe(4);
});

describe('qué es una novedad', () => {
  const mon = { species: 495, hp: 20 };
  const player = { packets: 3, phase: 'fighting', battle: { foes: [{ active: [0], mons: [mon] }] } };

  test('un paquete nuevo, un cambio en el campo o en la fase', () => {
    const before = news([player, player]);
    expect(news([player, { ...player, packets: 4 }])).not.toBe(before);
    expect(news([player, { ...player, phase: 'idle' }])).not.toBe(before);
    expect(news([player, { ...player, battle: { foes: [{ active: [0], mons: [{ ...mon, hp: 12 }] }] } }])).not.toBe(before);
  });

  test('si no cambia nada, el combate se da por parado, también cuando uno se ha ido y ya nadie manda nada', () => {
    const stall = new Stall();
    expect(stall.stuck(news([null, player]), 1000, 100)).toBe(false);
    expect(stall.stuck(news([null, player]), 1101, 100)).toBe(true);
  });
});

test('lo que ve cada uno al pararse cabe en una línea: quién está en el campo y con cuánta vida', () => {
  const side = (...mons: [number, number, number][]) => ({ active: [1], mons: mons.map(([species, hp, maxHp]) => ({ species, hp, maxHp })) });
  const battle = { player: side([18, 0, 40], [160, 12, 40]), foes: [side([504, 5, 9], [495, 9, 9]), side([501, 1, 9], [498, 8, 9])] };
  expect(sight({ packets: 27, phase: 'fighting', battle })).toBe('fighting, 27 paquetes; el suyo: 160 (12/40); enfrente: 495 (9/9) y 498 (8/9)');
  expect(sight({ packets: 3, phase: 'busy', battle: {} })).toBe('busy, 3 paquetes; BATTLE no ve ningún combate');
  expect(sight(null)).toBe('se ha ido');
});
