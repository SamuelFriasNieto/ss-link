import { describe, expect, test } from 'vitest';
import { placeCard } from '../../src/renderer/card-place';
import { placeScreens, PRESETS, swap, withPreset, type Arrangement, type Box } from '../../src/renderer/screen-layout';

const DS = [
  { x: 0, y: 0, width: 256, height: 192, touch: false },
  { x: 0, y: 192, width: 256, height: 192, touch: true },
];
const at = (a: Arrangement, space: { width: number; height: number }, size = 100, wide: number | null = null) => {
  const boxes = placeScreens(space, DS, a, size, wide);
  const { band, ...box } = placeCard(space, DS.map((area, i) => ({ area, ...boxes[i] })));
  return { boxes, band, box };
};
const overlap = (a: Box, b: Box) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

const SPACES = [
  { width: 900, height: 680 },
  { width: 620, height: 640 },
  { width: 1560, height: 900 },
  { width: 420, height: 460 },
];
const ARRANGEMENTS = PRESETS.flatMap((p) => [withPreset(p.id), swap(withPreset(p.id))]);

describe('la tarjeta', () => {
  test.each(SPACES)('nunca tapa la táctil ni se sale del hueco, en ninguna disposición (%o)', (space) => {
    for (const a of ARRANGEMENTS)
      for (const size of [60, 100])
        for (const wide of [null, 16 / 9]) {
          const { boxes, box } = at(a, space, size, wide);
          const what = JSON.stringify({ a, size, wide, box });
          expect(overlap(box, boxes[1]), what).toBe(false);
          expect(box.left >= 0 && box.top >= 0 && box.left + box.width <= space.width && box.top + box.height <= space.height, what).toBe(true);
        }
  });

  test('apiladas: estrecha, arriba a la derecha, junto a la pantalla de arriba', () => {
    const { boxes, box, band } = at(withPreset('stacked'), { width: 900, height: 680 });
    expect(band).toBe(false);
    expect(box.top).toBe(0);
    expect(box.left + box.width).toBe(900);
    expect(box.width).toBeLessThan(400);
    expect(box.top + box.height).toBeLessThanOrEqual(boxes[1].top);
  });

  test('apiladas, con sitio de sobra a la derecha, usa toda la altura', () => {
    expect(at(withPreset('stacked'), { width: 1560, height: 900 }).box.height).toBe(900);
  });

  test('en fila: ancha y baja, bajo las pantallas', () => {
    const { boxes, box, band } = at(withPreset('side'), { width: 900, height: 680 });
    expect(band).toBe(true);
    expect(box.width).toBe(900);
    expect(box.top).toBeGreaterThanOrEqual(boxes[0].top + boxes[0].height);
    expect(box.top + box.height).toBe(680);
  });

  test('en fila sin hueco debajo, sobre la pantalla que no es la táctil', () => {
    const { boxes, box, band } = at(withPreset('side'), { width: 900, height: 360 });
    expect(band).toBe(false);
    expect(overlap(box, boxes[1])).toBe(false);
    expect(box.height).toBe(360);
  });

  test('en fila con la táctil mayor: algo más estrecha si así cabe a su lado con toda la altura', () => {
    const { boxes, box, band } = at(withPreset('side-touch'), { width: 887, height: 679 });
    expect(band).toBe(false);
    expect(box.width).toBeGreaterThanOrEqual(260);
    expect(box.height).toBe(679);
    expect(overlap(box, boxes[1])).toBe(false);
  });

  test('sin pantalla táctil, a la derecha', () => {
    const [area] = DS;
    expect(placeCard({ width: 900, height: 600 }, [{ area, left: 50, top: 0, width: 800, height: 600 }])).toMatchObject({ top: 0, height: 600, band: false });
  });
});
