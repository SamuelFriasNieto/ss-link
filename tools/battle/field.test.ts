import { describe, expect, test } from 'vitest';
import { replacement, battleButton, hit, misread, slotOffsets, turns, type Reading } from './field';

/** Un contexto de mentira con el hueco de cada combatiente desde `at`, y basura que no sigue a nadie. */
function context(at: number, slots: number[], noise = 0): Uint8Array {
  const c = new Uint8Array(0x40).fill(0xee);
  c.set(slots, at);
  c[0x30] = noise;
  return c;
}

const reading = (hp: number[], slot: number, active = [slot]): Reading => ({ hp, active, context: context(0x10, [0, slot, 0, 0]) });

describe('hit', () => {
  test('el que pierde PS es el que está en el campo', () => {
    expect(hit([40, 30, 20], [40, 12, 20])).toBe(1);
    expect(hit([40, 30, 20], [40, 0, 20])).toBe(1);
  });

  test('sin golpes, o con más de uno que baja, no se sabe', () => {
    expect(hit([40, 30], [40, 30])).toBeNull();
    expect(hit([40, 30], [39, 29])).toBeNull();
    expect(hit([40, 30], [41, 30])).toBeNull();
  });

  test('si cambia el equipo (otro combate), no se sabe', () => {
    expect(hit([40, 30], [40, 30, 5])).toBeNull();
  });
});

describe('turns', () => {
  test('cada vez que recibe golpes otro, un turno con lo que había en esa lectura', () => {
    const r = [
      reading([10, 10, 10], 0),
      reading([0, 10, 10], 0),
      reading([0, 10, 10], 2), // ya está el 2 en el campo, pero aún no ha recibido nada
      reading([0, 10, 4], 2),
      reading([0, 10, 0], 2),
      reading([0, 0, 0], 1, [2]),
    ];
    const t = turns(r);
    expect(t.map((x) => x.slot)).toEqual([0, 2, 1]);
    expect(t[1].context).toBe(r[3].context);
    expect(t[2].active).toEqual([2]);
  });
});

describe('misread', () => {
  test('los turnos en los que el motor no dice el que recibe los golpes', () => {
    const t = turns([reading([9, 9, 9], 0), reading([0, 9, 9], 0), reading([0, 9, 0], 2, [1]), reading([0, 0, 0], 1)]);
    expect(misread(t).map((x) => x.slot)).toEqual([2]);
  });
});

describe('slotOffsets', () => {
  test('dónde empieza, en el contexto, el campo que sigue al que está en el campo (sin el número de combatiente)', () => {
    const t = turns([reading([9, 9, 9, 9], 0), reading([0, 9, 9, 9], 0), reading([0, 9, 9, 0], 3), reading([0, 0, 9, 0], 1)]);
    expect(slotOffsets(t, 1)).toEqual([0x10]);
  });

  test('sin contexto en algún turno, no se busca', () => {
    const t = turns([reading([9, 9], 0), { hp: [0, 9], active: [0], context: null }, reading([0, 0], 1)]);
    expect(slotOffsets(t, 1)).toEqual([]);
  });
});

test('rechaza el cambio aunque el motor ya anuncie al siguiente rival antes del diálogo', () => {
  const button = battleButton();
  expect(button([16, 16, 16])).toBe('A');
  for (let i = 0; i < 60; i++) expect(button([0, 16, 16])).toBe('B');
  expect(button([0, 16, 16])).toBe('A');
  expect(button([0, 0, 16])).toBe('B');
  const patient = battleButton(61);
  for (let i = 0; i < 61; i++) expect(patient([0, 16])).toBe('B');
  expect(patient([0, 16])).toBe('A');
});

test('si cae el primero se elige al compañero que puede luchar incluso sin hueco activo', () => {
  expect(replacement([0, 40], [0])).toBe(1);
  expect(replacement([0, 40], [])).toBe(1);
  expect(replacement([0, 40], [1])).toBe(-1);
  expect(replacement([0, 0], [1])).toBe(-1);
});
