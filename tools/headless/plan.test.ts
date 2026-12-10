import { describe, expect, test } from 'vitest';
import { parsePlan } from './plan';

describe('parsePlan', () => {
  test('acepta los pasos del plan de ejemplo', () => {
    expect(
      parsePlan([{ wait: 400 }, { press: 'START', after: 120 }, { press: 'A+B', frames: 10 }, { shot: 'a' }, { dump: 'a' }]),
    ).toEqual([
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

  test('un paso que no es un objeto dice qué paso es', () => {
    expect(() => parsePlan([{ wait: 1 }, null])).toThrow(/paso 2/);
    expect(() => parsePlan([5])).toThrow(/paso 1/);
  });
});
