// El motor visto desde la ventana, y lo que jsdom no tiene.
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { FromEngine } from '../../src/engine/protocol';

type Session = Extract<FromEngine, { t: 'session' }>;

/** El canal con un proceso de motor de mentira, como el que entrega el preload. */
export function engineArrives() {
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const sent: { t: string; [k: string]: unknown }[] = [];
  /** Tipos de mensaje cuyo próximo envío falla. */
  const failNext = new Set<string>();
  const port = {
    addEventListener: (_t: string, cb: (e: { data: unknown }) => void) => void listeners.push(cb),
    start() {},
    postMessage: (m: never) => {
      if (failNext.has((m as { t: string }).t)) {
        failNext.delete((m as { t: string }).t);
        throw new Error('canal roto');
      }
      sent.push(m);
    },
  };
  const ev = new Event('message');
  Object.defineProperty(ev, 'data', { value: 'engine-port' });
  Object.defineProperty(ev, 'ports', { value: [port] });
  act(() => void window.dispatchEvent(ev));
  return {
    /** Lo que la ventana ha mandado al motor, de un tipo. */
    sent: (t: string) => sent.filter((m) => m.t === t),
    /** En qué orden han salido los mensajes de esos tipos. */
    order: (types: string[]) => sent.map((m) => m.t).filter((t) => types.includes(t)),
    failOnce: (t: string) => void failNext.add(t),
    engine: (m: FromEngine) => act(() => listeners.forEach((cb) => cb({ data: m }))),
  };
}

export const DS = [
  { x: 0, y: 0, width: 256, height: 192, touch: false },
  { x: 0, y: 192, width: 256, height: 192, touch: true },
];

export const sessionOf = (over: Partial<Session> = {}): Session => ({
  t: 'session',
  label: 'SoulSilver',
  gameId: null,
  locale: 'es',
  level: 'exact',
  gameCode: 'IPGS',
  features: [],
  hello: { systemId: 'nds', familyId: null, engineId: null, versionId: null, label: 'SoulSilver', familyWire: null, features: [] },
  keepsSound: true,
  screens: DS,
  stick: false,
  withoutXY: false,
  clockSetInGame: false,
  canWiden: false,
  resolution: { wanted: 1, shown: 1 },
  savedAt: null,
  states: { slots: [null, null, null, null], canUndo: false },
  ...over,
});

/** Lo pintado en cada lienzo: dónde se ha puesto la imagen y qué trozo. */
export type Painted = { canvas: HTMLCanvasElement; args: number[] };

/** Lienzos que apuntan lo que se pinta, un hueco de 1000×768 para el juego y un AudioContext que no suena. */
export function stubBrowser(): { painted: Painted[]; gains: { gain: { value: number } }[] } {
  const painted: Painted[] = [];
  const gains: { gain: { value: number } }[] = [];
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    // Lo demás (lo que se dibuja encima del juego) no hace nada.
    const own: Record<string | symbol, unknown> = {
      putImageData: (_image: unknown, ...args: number[]) => painted.push({ canvas: this, args }),
      measureText: () => ({ width: 0 }),
    };
    return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}) });
  } as never;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly cb: (e: unknown[]) => void) {}
      observe = () => this.cb([{ contentRect: { width: 1000, height: 768 } }]);
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number,
      ) {}
    },
  );
  vi.stubGlobal(
    'AudioContext',
    class {
      destination = {};
      audioWorklet = { addModule: () => new Promise(() => {}) };
      createGain = () => {
        const node = { gain: { value: 1 }, connect() {} };
        gains.push(node);
        return node;
      };
      close = async () => {};
    },
  );
  return { painted, gains };
}

/** Una tarjeta gráfica que apunta lo que se le pide. `broken`: no compila los filtros. */
export function fakeGl({ broken = false } = {}) {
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
  return {
    gl,
    of: (name: string) => calls.filter(([n]) => n === name).map(([, ...args]) => args),
    lose: (v: boolean) => (lost = v),
    mend: () => (broken = false),
  };
}
