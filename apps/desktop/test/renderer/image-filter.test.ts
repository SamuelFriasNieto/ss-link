// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { canFilter, paintFiltered } from '../../src/renderer/image-filter';
import { DS } from './fake-engine';

const image = { data: new Uint8ClampedArray(256 * 384 * 4), width: 256, height: 384 } as ImageData;

/** Una tarjeta gráfica que apunta lo que se le pide. `broken`: no compila los filtros. */
function fakeGl({ broken = false } = {}) {
  const calls: [string, ...unknown[]][] = [];
  let lost = false;
  const own: Record<string | symbol, unknown> = {
    getShaderParameter: () => !broken,
    getProgramParameter: () => !broken,
    getShaderInfoLog: () => 'no compila',
    isContextLost: () => lost,
  };
  const gl = new Proxy(own, {
    get: (t, k) => t[k] ?? (/^[A-Z]/.test(String(k)) ? k : (...args: unknown[]) => (calls.push([String(k), ...args]), {})),
  });
  return { gl, of: (name: string) => calls.filter(([n]) => n === name).map(([, ...args]) => args), lose: (v: boolean) => (lost = v) };
}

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
    [['UNPACK_SKIP_PIXELS', 0], ['UNPACK_SKIP_ROWS', 0]],
    [['UNPACK_SKIP_PIXELS', 0], ['UNPACK_SKIP_ROWS', 192]],
  ]);
  expect(cards.map((c) => c.of('drawArrays').length)).toEqual([1, 1]);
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
