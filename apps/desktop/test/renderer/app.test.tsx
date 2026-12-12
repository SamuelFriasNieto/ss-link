// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';

let crashed: (code: number) => void = () => {};
let roomsUrl: string | null = null;
let updateReady: (version: string) => void = () => {};

afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
  roomsUrl = null;
  cleanup();
  window.localStorage.clear();
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  const api: SslinkApi = {
    pickRom: async () => null,
    lastRom: async () => null,
    loadRom: async () => {},
    onEngineCrashed: (cb) => void (crashed = cb),
    onAutoload: () => {},
    appInfo: async () => ({ version: '0.2.0', roomsUrl }),
    onUpdateReady: (cb) => void (updateReady = cb),
    openUpdateNews: async () => {},
    restartToUpdate: async () => {},
  };
  window.sslink = api;
});

test('si el motor cae, la ventana lo dice y se puede volver a cargar', async () => {
  render(<App />);
  await act(async () => crashed(3221225477));
  expect(screen.getByText(/El motor se ha cerrado inesperadamente \(código 3221225477\)/)).toBeTruthy();
  expect(screen.getByText('Cargar ROM')).toBeTruthy();
});

test('la ventana avisa cuando hay una versión nueva lista', async () => {
  render(<App />);
  await act(async () => updateReady('0.4.0'));
  expect(screen.getByText(/La versión 0\.4\.0 está lista/)).toBeTruthy();
});

test('la sala se puede usar sin haber cargado ninguna ROM', async () => {
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  expect(await screen.findByText('Crear sala')).toBeTruthy();
});

test('sin servidor de salas configurado, la ventana lo dice y todo lo demás sigue igual', async () => {
  render(<App />);
  expect(await screen.findByText(/Servidor de salas sin configurar/)).toBeTruthy();
  expect(screen.getByText('Cargar ROM')).toBeTruthy();
});

/** WebSocket de mentira: guarda lo que manda la app y deja simular al servidor. */
class FakeWebSocket {
  static last: FakeWebSocket | null = null;
  sent: { t: string; hello?: unknown }[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
}

/** El canal con un proceso de motor de mentira, como el que entrega el preload. */
function engineArrives() {
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const port = { addEventListener: (_t: string, cb: (e: { data: unknown }) => void) => void listeners.push(cb), start() {}, postMessage() {} };
  const ev = new Event('message');
  Object.defineProperty(ev, 'data', { value: 'engine-port' });
  Object.defineProperty(ev, 'ports', { value: [port] });
  act(() => void window.dispatchEvent(ev));
  return (m: unknown) => act(() => listeners.forEach((cb) => cb({ data: m })));
}

test('la sala anuncia el juego del motor que arranca y lo retira si ese motor cae', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(screen.getByText('Crear sala'));
  const ws = FakeWebSocket.last!;
  act(() => {
    ws.onopen?.({});
    ws.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [] }) });
  });

  const engine = engineArrives();
  const hello = { systemId: 'nds', familyId: 'pokemon', engineId: 'pokemon-hgss', versionId: 'soul-silver-es', label: 'SoulSilver', familyWire: 1, features: [] };
  engine({ t: 'session', label: 'SoulSilver', level: 'exact', gameCode: 'IPGS', features: [], hello });
  expect(ws.sent.at(-1)).toEqual({ t: 'game', hello });

  await act(async () => crashed(1));
  expect(ws.sent.at(-1)).toEqual({ t: 'game', hello: null });
});

test('en la sala, sin juego cargado, hay chat: se envía a todos y llega lo que escriben los demás', async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  roomsUrl = 'ws://127.0.0.1:8787';
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Samuel' } });
  fireEvent.click(screen.getByText('Crear sala'));
  expect(screen.queryByLabelText('Mensaje')).toBeNull();
  const ws = FakeWebSocket.last!;
  const ana = { id: 'a1', name: 'Ana', appVersion: '0.2.0', game: null };
  act(() => {
    ws.onopen?.({});
    ws.onmessage?.({ data: JSON.stringify({ t: 'welcome', you: 'p0', peers: [ana] }) });
  });

  fireEvent.change(screen.getByLabelText('Mensaje'), { target: { value: 'hola 👋' } });
  fireEvent.keyDown(screen.getByLabelText('Mensaje'), { key: 'Enter' });
  expect(ws.sent.at(-1)).toEqual({ t: 'send', to: '*', ch: 'app.chat', msg: { v: 1, text: 'hola 👋' } });

  act(() => ws.onmessage?.({ data: JSON.stringify({ t: 'msg', from: 'a1', ch: 'app.chat', msg: { v: 1, text: '¡buenas!' } }) }));
  expect(screen.getByText(/^: ¡buenas!$/).closest('li')!.textContent).toMatch(/^\d\d:\d\dAna: ¡buenas!$/);
});
