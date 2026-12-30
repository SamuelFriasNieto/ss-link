// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { canFilter, paintFiltered } from '../../src/renderer/image-filter';
import { DS, fakeGl } from './fake-engine';

const image = { data: new Uint8ClampedArray(256 * 384 * 4), width: 256, height: 384 } as ImageData;

const canvas = (gl: unknown, width = 512, height = 384) => {
  const c = document.createElement('canvas');
  c.getContext = vi.fn(() => gl) as never;
  Object.defineProperty(c, 'clientWidth', { value: width });
  Object.defineProperty(c, 'clientHeight', { value: height });
  return c;
};

beforeEach(() => {
  vi.stubGlobal('devicePixelRatio', 1);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('cada lienzo recibe solo su pantalla, y mide los píxeles reales que ocupa', () => {
  vi.stubGlobal('devicePixelRatio', 1.5);
  const cards = [fakeGl(), fakeGl()];
  const canvases = cards.map((c) => canvas(c.gl));
  paintFiltered(image, DS, canvases, 'xbrz');
  expect(canvases.map((c) => [c.width, c.height, c.hidden])).toEqual([
    [768, 576, false],
    [768, 576, false],
  ]);
  expect(cards.map((c) => c.of('pixelStorei').filter(([k]) => k !== 'UNPACK_ROW_LENGTH'))).toEqual([
    [
      ['UNPACK_SKIP_PIXELS', 0],
      ['UNPACK_SKIP_ROWS', 0],
    ],
    [
      ['UNPACK_SKIP_PIXELS', 0],
      ['UNPACK_SKIP_ROWS', 192],
    ],
  ]);
  expect(cards.map((c) => c.of('drawArrays').length)).toEqual([1, 1]);
});

test('con una imagen al doble de resolución, cada lienzo recibe su pantalla entera', () => {
  const cards = [fakeGl(), fakeGl()];
  paintFiltered(
    { data: new Uint8ClampedArray(512 * 768 * 4), width: 512, height: 768 } as ImageData,
    DS,
    cards.map((c) => canvas(c.gl)),
    'lcd',
  );
  expect(cards.map((c) => c.of('texImage2D')[0].slice(3, 5))).toEqual([
    [512, 384],
    [512, 384],
  ]);
  expect(cards[1].of('pixelStorei')).toEqual([
    ['UNPACK_ROW_LENGTH', 512],
    ['UNPACK_SKIP_PIXELS', 0],
    ['UNPACK_SKIP_ROWS', 384],
  ]);
  expect(cards[0].of('uniform1f')[0][1]).toBe(2); // la rejilla sigue siendo la de la consola
});

test('el filtro se compila una vez, y otra al cambiar a otro', () => {
  const card = fakeGl();
  const one = [canvas(card.gl)];
  paintFiltered(image, DS, one, 'xbrz');
  paintFiltered(image, DS, one, 'xbrz');
  expect(card.of('linkProgram')).toHaveLength(1);
  paintFiltered(image, DS, one, 'lcd');
  paintFiltered(image, DS, one, 'xbrz');
  expect(card.of('linkProgram')).toHaveLength(2);
});

test.each([
  ['no hay WebGL', () => null],
  ['el filtro no compila', () => fakeGl({ broken: true }).gl],
])('si %s, el lienzo se esconde y se ve la imagen de siempre; no se reintenta en cada fotograma', (_why, gl) => {
  const c = canvas(gl());
  expect(() => paintFiltered(image, DS, [c, null], 'xbrz')).not.toThrow();
  paintFiltered(image, DS, [c, null], 'xbrz');
  expect(c.hidden).toBe(true);
  expect(c.getContext).toHaveBeenCalledTimes(1);
  expect(console.error).toHaveBeenCalledTimes(1);
});

test('si un filtro no compila, los demás siguen valiendo', () => {
  const card = fakeGl({ broken: true });
  const c = canvas(card.gl);
  paintFiltered(image, DS, [c], 'xbrz');
  card.mend();
  paintFiltered(image, DS, [c], 'lcd');
  expect(c.hidden).toBe(false);
  paintFiltered(image, DS, [c], 'xbrz');
  expect(c.hidden).toBe(true);
});

test('si la tarjeta gráfica se reinicia, se esconde hasta que vuelve', () => {
  const card = fakeGl();
  const c = canvas(card.gl);
  paintFiltered(image, DS, [c], 'lcd');
  card.lose(true);
  const lost = new Event('webglcontextlost', { cancelable: true });
  c.dispatchEvent(lost);
  expect(lost.defaultPrevented).toBe(true); // si no, no volvería
  paintFiltered(image, DS, [c], 'lcd');
  expect(c.hidden).toBe(true);
  card.lose(false);
  c.dispatchEvent(new Event('webglcontextrestored'));
  paintFiltered(image, DS, [c], 'lcd');
  expect(c.hidden).toBe(false);
  expect(card.of('linkProgram')).toHaveLength(2);
});

test('canFilter: hace falta una tarjeta gráfica que lo haga sin ir a tirones', () => {
  const asked = vi.fn<(type: string, options: unknown) => unknown>(() => null);
  HTMLCanvasElement.prototype.getContext = asked as never;
  expect(canFilter()).toBe(false);
  expect(asked.mock.calls[0]).toEqual(['webgl2', expect.objectContaining({ failIfMajorPerformanceCaveat: true })]);
  asked.mockReturnValue(fakeGl().gl);
  expect(canFilter()).toBe(true);
});
