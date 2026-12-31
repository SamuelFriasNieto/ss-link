import { describe, expect, test, vi } from 'vitest';
import { paintScreens, scaleOf, showFrame } from '../../src/renderer/screen';

const DS = [
  { x: 0, y: 0, width: 256, height: 192, touch: false },
  { x: 0, y: 192, width: 256, height: 192, touch: true },
];

describe('una imagen a más resolución que la consola (ADR 0070)', () => {
  test('cuántas veces es más grande', () => {
    expect([256, 512, 768].map((width) => scaleOf({ width }, DS))).toEqual([1, 2, 3]);
  });

  test('cada lienzo crece con ella y enseña su pantalla; al volver a la de siempre, encoge', () => {
    const put = vi.fn();
    const lienzos = DS.map(() => ({ width: 256, height: 192, getContext: () => ({ putImageData: put }) }) as unknown as HTMLCanvasElement);
    paintScreens({ width: 512, height: 768 } as ImageData, DS, lienzos);
    expect(lienzos.map((c) => [c.width, c.height])).toEqual([
      [512, 384],
      [512, 384],
    ]);
    expect(put.mock.calls.map(([, ...at]) => at)).toEqual([
      [-0, -0, 0, 0, 512, 384],
      [-0, -384, 0, 384, 512, 384],
    ]);
    paintScreens({ width: 256, height: 384 } as ImageData, DS, lienzos);
    expect(lienzos.map((c) => [c.width, c.height])).toEqual([
      [256, 192],
      [256, 192],
    ]);
  });

  test('si el tamaño no cambia, el lienzo no se toca: ponérselo lo borraría', () => {
    const sized = vi.fn();
    const lienzo = {
      get width() {
        return 512;
      },
      set width(_v) {
        sized();
      },
      get height() {
        return 384;
      },
      set height(_v) {
        sized();
      },
      getContext: () => null,
    } as unknown as HTMLCanvasElement;
    paintScreens({ width: 512, height: 768 } as ImageData, DS.slice(0, 1).concat(DS[1]), [lienzo, null]);
    expect(sized).not.toHaveBeenCalled();
  });
});

describe('showFrame', () => {
  const frame = { rgba: new ArrayBuffer(4), width: 1, height: 1 };

  test('pinta el fotograma y lo confirma', () => {
    const calls: string[] = [];
    showFrame(
      frame,
      () => calls.push('pinta'),
      () => calls.push('confirma'),
    );
    expect(calls).toEqual(['pinta', 'confirma']);
  });

  test('si pintar falla, confirma igualmente (si no, la imagen se congelaría)', () => {
    let acked = false;
    expect(() =>
      showFrame(
        frame,
        () => {
          throw new Error('canvas roto');
        },
        () => (acked = true),
      ),
    ).not.toThrow();
    expect(acked).toBe(true);
  });
});
