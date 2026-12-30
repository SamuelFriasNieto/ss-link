import { describe, expect, test } from 'vitest';
import { fitInside, placeScreens, PRESETS, presetOf, swap, withPreset, type Arrangement } from '../../src/renderer/screen-layout';

const DS = [
  { x: 0, y: 0, width: 256, height: 192, touch: false },
  { x: 0, y: 192, width: 256, height: 192, touch: true },
];
const stacked: Arrangement = { direction: 'stacked', split: 50, swapped: false };
const side: Arrangement = { direction: 'side', split: 50, swapped: false };
const place = (a: Arrangement, width = 1000, height = 800, size = 100) => placeScreens({ width, height }, DS, a, size);
const right = (b: { left: number; width: number }) => b.left + b.width;
const bottom = (b: { top: number; height: number }) => b.top + b.height;

describe('placeScreens', () => {
  test('apiladas: iguales, pegadas, centradas y tan grandes como quepan', () => {
    const [top, touch] = place(stacked, 1000, 768);
    expect(top).toEqual({ left: 244, top: 0, width: 512, height: 384 });
    expect(touch).toEqual({ left: 244, top: 384, width: 512, height: 384 });
  });

  test('lado a lado: iguales, pegadas, centradas y tan grandes como quepan', () => {
    const [top, touch] = place(side, 1024, 800);
    expect(top).toEqual({ left: 0, top: 208, width: 512, height: 384 });
    expect(touch).toEqual({ left: 512, top: 208, width: 512, height: 384 });
  });

  test('el reparto dice cuánto más grande es una que otra', () => {
    const [top, touch] = place({ ...stacked, split: 75 });
    expect(top.width / touch.width).toBeCloseTo(3, 1);
    const [a, b] = place({ ...side, split: 25 });
    expect(a.width / b.width).toBeCloseTo(1 / 3, 1);
  });

  test('con tamaños distintos, la pequeña queda centrada con la grande', () => {
    const [top, touch] = place({ ...stacked, split: 65 });
    expect(Math.abs(top.left + top.width / 2 - (touch.left + touch.width / 2))).toBeLessThanOrEqual(1);
    const [a, b] = place({ ...side, split: 65 });
    expect(Math.abs(a.top + a.height / 2 - (b.top + b.height / 2))).toBeLessThanOrEqual(1);
  });

  test('intercambiadas, la táctil va primero', () => {
    const [top, touch] = place({ ...side, swapped: true });
    expect(right(touch)).toBe(top.left);
    const [top2, touch2] = place({ ...stacked, swapped: true });
    expect(bottom(touch2)).toBe(top2.top);
  });

  test('el tamaño reduce todo y lo deja centrado', () => {
    const [top, touch] = place(stacked, 1000, 768, 50);
    expect(top).toEqual({ left: 372, top: 192, width: 256, height: 192 });
    expect(touch.top).toBe(384);
  });

  test.each([
    [1000, 800],
    [400, 1200],
    [1800, 300],
    [37, 41],
  ])('en un hueco de %s×%s nada se sale ni se deforma', (width, height) => {
    for (const p of PRESETS) {
      for (const split of [25, p.split, 75]) {
        for (const box of place({ ...p, split }, width, height)) {
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.top).toBeGreaterThanOrEqual(0);
          expect(right(box)).toBeLessThanOrEqual(width);
          expect(bottom(box)).toBeLessThanOrEqual(height);
          expect(Math.abs(box.width - (box.height * 4) / 3)).toBeLessThanOrEqual(2.5); // el redondeo a píxeles
        }
      }
    }
  });

  test('una consola de una pantalla la enseña entera, sin importar la disposición', () => {
    const gba = [{ x: 0, y: 0, width: 240, height: 160, touch: false }];
    expect(placeScreens({ width: 480, height: 480 }, gba, { ...side, split: 25, swapped: true }, 100)).toEqual([{ left: 0, top: 80, width: 480, height: 320 }]);
  });

  test('sin sitio todavía, no falla', () => {
    expect(place(stacked, 0, 0)).toEqual([
      { left: 0, top: 0, width: 0, height: 0 },
      { left: 0, top: 0, width: 0, height: 0 },
    ]);
  });
});

describe('las disposiciones del desplegable', () => {
  test('elegir una y preguntar cuál es da la misma', () => {
    for (const p of PRESETS) expect(presetOf(withPreset(p.id))).toBe(p.id);
  });

  test('mover el reparto cambia el nombre que se muestra', () => {
    expect(presetOf({ ...stacked, split: 51 })).toBe('stacked-top');
    expect(presetOf({ ...stacked, split: 30 })).toBe('stacked-touch');
    expect(presetOf({ ...side, split: 70 })).toBe('side-top');
    expect(presetOf({ ...side, split: 40 })).toBe('side-touch');
  });

  test('intercambiar pone cada pantalla en el hueco de la otra, con su tamaño; y otra vez lo deshace', () => {
    for (const a of [
      { ...stacked, split: 65 },
      { ...side, split: 30 },
    ]) {
      const [top, touch] = place(a);
      const [top2, touch2] = place(swap(a));
      expect(top2).toEqual(touch);
      expect(touch2).toEqual(top);
      expect(swap(swap(a))).toEqual(a);
    }
  });
});

describe('panorámica (ADR 0064)', () => {
  const WIDE = 16 / 9;
  const wide = (a: Arrangement, width: number, height: number) => placeScreens({ width, height }, DS, a, 100, WIDE);

  test('la pantalla que no es táctil gana ancho, y la táctil no se deforma', () => {
    const [top, touch] = wide(stacked, 2000, 768);
    expect(top).toEqual({ left: 659, top: 0, width: 682, height: 384 });
    expect(touch).toEqual({ left: 744, top: 384, width: 512, height: 384 });
  });

  test('si no cabe a lo ancho, todo se reduce hasta caber', () => {
    const [top, touch] = wide(side, 1000, 800);
    expect(top.left).toBe(0);
    expect(right(touch)).toBe(1000);
    expect(top.width / top.height).toBeCloseTo(WIDE, 1);
    expect(touch.width / touch.height).toBeCloseTo(4 / 3, 1);
  });

  test('una imagen de otra proporción se centra en su hueco, a toda la altura', () => {
    expect(fitInside({ left: 659, top: 0, width: 682, height: 384 }, 4 / 3)).toEqual({ left: 744, top: 0, width: 512, height: 384 });
    expect(fitInside({ left: 10, top: 20, width: 512, height: 384 }, 4 / 3)).toEqual({ left: 10, top: 20, width: 512, height: 384 });
  });

  test('una más ancha que su hueco se queda dentro', () => {
    expect(fitInside({ left: 0, top: 0, width: 512, height: 384 }, 2)).toEqual({ left: 0, top: 64, width: 512, height: 256 });
  });
});

describe('dos pantallas de distinto tamaño (3DS)', () => {
  const N3DS = [
    { x: 0, y: 0, width: 400, height: 240, touch: false },
    { x: 40, y: 240, width: 320, height: 240, touch: true },
  ];
  const on3ds = (a: Arrangement, width: number, height: number) => placeScreens({ width, height }, N3DS, a, 100);

  test('apiladas a partes iguales, los píxeles de las dos miden lo mismo y la táctil queda centrada, como en la consola', () => {
    const [top, touch] = on3ds(stacked, 1000, 960);
    expect(top).toEqual({ left: 100, top: 0, width: 800, height: 480 });
    expect(touch).toEqual({ left: 180, top: 480, width: 640, height: 480 });
  });

  test('lado a lado a partes iguales, llenan el ancho con la misma altura', () => {
    const [top, touch] = on3ds(side, 1440, 900);
    expect(top).toEqual({ left: 0, top: 210, width: 800, height: 480 });
    expect(touch).toEqual({ left: 800, top: 210, width: 640, height: 480 });
  });

  test.each(PRESETS)('$id: ninguna se deforma, se sale ni pisa a la otra', (p) => {
    for (const [width, height] of [
      [1000, 800],
      [400, 1200],
      [1800, 300],
    ]) {
      for (const split of [25, p.split, 75]) {
        const boxes = on3ds({ ...p, split }, width, height);
        boxes.forEach((box, i) => {
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.top).toBeGreaterThanOrEqual(0);
          expect(right(box)).toBeLessThanOrEqual(width);
          expect(bottom(box)).toBeLessThanOrEqual(height);
          expect(Math.abs(box.width - (box.height * N3DS[i].width) / N3DS[i].height)).toBeLessThanOrEqual(2.5);
        });
        const [first, second] = p.swapped ? [boxes[1], boxes[0]] : boxes;
        expect(p.direction === 'side' ? right(first) : bottom(first)).toBe(p.direction === 'side' ? second.left : second.top);
      }
    }
  });
});
