import { describe, expect, test } from 'vitest';
import { parsePlan } from './plan';

describe('parsePlan', () => {
  test('acepta los pasos del plan de ejemplo', () => {
    expect(parsePlan([{ wait: 400 }, { press: 'START', after: 120 }, { press: 'A+B', frames: 10 }, { shot: 'a' }, { dump: 'a' }])).toEqual([
      { wait: 400 },
      { press: ['START'], frames: 6, after: 120 },
      { press: ['A', 'B'], frames: 10, after: 0 },
      { shot: 'a' },
      { dump: 'a' },
    ]);
  });

  test('rechaza pasos desconocidos, botones que no existen y valores inválidos', () => {
    expect(() => parsePlan([{ espera: 10 }])).toThrow(/paso 1/);
    expect(() => parsePlan([{ press: 'TURBO' }])).toThrow(/TURBO/);
    expect(() => parsePlan([{ wait: -5 }])).toThrow(/paso 1/);
    expect(() => parsePlan([{ shot: '../fuera' }])).toThrow(/paso 1/);
    expect(() => parsePlan({ wait: 1 })).toThrow(/lista/);
  });
  test('rechaza botones vacíos (antes "A+" acababa pulsando B)', () => {
    for (const press of ['A+', '', 'A++B']) expect(() => parsePlan([{ press }])).toThrow(/paso 1/);
  });

  test('cada paso hace exactamente una cosa, y no se aceptan claves desconocidas', () => {
    expect(() => parsePlan([{ press: 'A', wait: 5 }])).toThrow(/paso 1.*una sola acción/);
    expect(() => parsePlan([{ wait: 5, dump: 'x' }])).toThrow(/paso 1.*una sola acción/);
    expect(() => parsePlan([{ press: 'A', fram: 10 }])).toThrow(/paso 1.*fram/);
    expect(() => parsePlan([{ wait: 5, after: 3 }])).toThrow(/paso 1.*after/);
  });

  test('toca un punto de la pantalla de abajo y guarda la partida en un archivo', () => {
    expect(parsePlan([{ touch: [128, 96] }, { touch: [0, 191], frames: 20, after: 60 }, { save: 'inicial' }])).toEqual([
      { touch: [128, 96], frames: 6, after: 0 },
      { touch: [0, 191], frames: 20, after: 60 },
      { save: 'inicial' },
    ]);
    for (const touch of [[256, 0], [0, 192], [-1, 5], [1.5, 2], [1], [1, 2, 3], 'A', null])
      expect(() => parsePlan([{ touch }]), JSON.stringify(touch)).toThrow(/paso 1.*touch/);
    expect(() => parsePlan([{ touch: [1, 1], press: 'A' }])).toThrow(/una sola acción/);
    expect(() => parsePlan([{ save: '../fuera' }])).toThrow(/paso 1.*save/);
  });

  test('el toque se mide en la pantalla táctil de la consola', () => {
    expect(parsePlan([{ touch: [319, 239] }], { until: true, touchScreen: [320, 240] })).toEqual([{ touch: [319, 239], frames: 6, after: 0 }]);
    expect(() => parsePlan([{ touch: [320, 0] }], { until: true, touchScreen: [320, 240] })).toThrow(/320 × 240/);
  });

  test('enciende y apaga el texto instantáneo', () => {
    expect(parsePlan([{ instantText: true }, { instantText: false }])).toEqual([{ instantText: true }, { instantText: false }]);
    expect(() => parsePlan([{ instantText: 1 }])).toThrow(/paso 1.*instantText/);
  });

  test('un paso que no es un objeto dice qué paso es', () => {
    expect(() => parsePlan([{ wait: 1 }, null])).toThrow(/paso 2/);
    expect(() => parsePlan([5])).toThrow(/paso 1/);
  });

  test('espera a una condición, pulsando o no mientras tanto', () => {
    expect(
      parsePlan([{ until: 'map', press: 'A' }, { until: 'battle', press: 'LEFT,B+RIGHT', frames: 10, after: 4, max: 5000 }, { until: 'battle-end' }], {
        until: true,
      }),
    ).toEqual([
      { until: { kind: 'map' }, keys: [['A']], frames: 6, after: 20, max: 3600 },
      { until: { kind: 'battle' }, keys: [['LEFT'], ['B', 'RIGHT']], frames: 10, after: 4, max: 5000 },
      { until: { kind: 'battle-end' }, keys: [], frames: 6, after: 20, max: 3600 },
    ]);
  });

  test('para andar, la tecla dura un paso: un toque corto solo gira al personaje', () => {
    expect(parsePlan([{ until: 'battle', press: 'LEFT,RIGHT' }], { until: true })).toEqual([
      { until: { kind: 'battle' }, keys: [['LEFT'], ['RIGHT']], frames: 24, after: 20, max: 3600 },
    ]);
  });

  test('rechaza una espera mal escrita', () => {
    for (const bad of [
      { until: 'mapa' },
      { until: 3 },
      { until: 'map', press: 'TURBO' },
      { until: 'map', press: 'A,' },
      { until: 'map', max: 0 },
      { until: 'map', maximo: 5 },
      { press: 'A', max: 5 },
    ])
      expect(() => parsePlan([bad], { until: true }), JSON.stringify(bad)).toThrow(/paso 1/);
  });

  test('una herramienta que no sabe esperar rechaza el paso, en vez de saltárselo', () => {
    expect(() => parsePlan([{ until: 'map' }])).toThrow(/paso 1.*until/);
  });
});
