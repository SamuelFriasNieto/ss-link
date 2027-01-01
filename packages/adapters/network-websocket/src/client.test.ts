import type { PeerHello, RoomPeer } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { RoomClient, type RoomState, type SocketLike } from './client';

/** Un WebSocket de mentira: guarda lo enviado y deja simular lo que hace el servidor. */
class FakeSocket implements SocketLike {
  sent: unknown[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  // Lo que hace el servidor:
  open() {
    this.onopen?.({});
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: typeof msg === 'string' ? msg : JSON.stringify(msg) });
  }
  drop() {
    this.onclose?.({});
  }
}

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
  versionId: 'soul-silver-es',
  label: 'SoulSilver',
  familyWire: 1,
  features: ['friend-panel'],
};
const pablo: RoomPeer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: null };

let sockets: FakeSocket[];
let client: RoomClient;
let states: RoomState[];
let peers: RoomPeer[][];
const last = () => sockets[sockets.length - 1];

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  states = [];
  peers = [];
  client = new RoomClient({
    serverUrl: 'wss://salas.example.dev',
    appVersion: '0.2.0',
    locale: 'es',
    connect: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
  });
  client.onState((s) => states.push(s));
  client.onPeers((p) => peers.push(p));
});
afterEach(() => vi.useRealTimers());

/** Entra en la sala K7QX2M y el servidor le da la bienvenida con `others`. */
function enter(others: RoomPeer[] = []) {
  client.join('k7q-x2m', ' Samuel ');
  last().open();
  last().receive({ t: 'welcome', you: 'p0', peers: others });
}

describe('RoomClient: entrar y salir', () => {
  test('conecta a la sala con el código normalizado, se presenta y queda dentro con los demás jugadores', () => {
    client.join('k7q-x2m', ' Samuel ');
    expect(last().url).toBe('wss://salas.example.dev/rooms/K7QX2M?v=1');
    expect(client.state).toEqual({ s: 'connecting', code: 'K7QX2M' });
    last().open();
    expect(last().sent).toEqual([{ t: 'join', name: 'Samuel', appVersion: '0.2.0' }]);
    last().receive({ t: 'welcome', you: 'p0', peers: [pablo] });
    expect(client.state).toEqual({ s: 'in', code: 'K7QX2M', you: 'p0' });
    expect(client.peers).toEqual([pablo]);
    expect(peers.at(-1)).toEqual([pablo]);
  });

  test('un código o un nombre no válidos no conectan y explican por qué', () => {
    expect(() => client.join('K7QX20', 'Samuel')).toThrow(/código/i);
    expect(() => client.join('K7QX2M', '   ')).toThrow(/nombre/i);
    expect(sockets).toHaveLength(0);
  });

  test('el motivo sale en el idioma de la app', () => {
    const english = new RoomClient({ serverUrl: 'wss://salas.example.dev', appVersion: '0.2.0', locale: 'en' });
    expect(() => english.join('K7QX20', 'Samuel')).toThrow(/room code/i);
    expect(() => english.join('K7QX2M', '   ')).toThrow(/name/i);
  });

  test('salir cierra la conexión, vacía la lista y no vuelve a conectar', () => {
    enter([pablo]);
    client.leave();
    expect(last().closed).toBe(true);
    expect(client.state).toEqual({ s: 'out' });
    expect(client.peers).toEqual([]);
    last().drop();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(client.state).toEqual({ s: 'out' });
  });

  test('entrar en otra sala cierra la conexión anterior', () => {
    enter();
    const first = last();
    client.join('ABCDEF', 'Samuel');
    expect(first.closed).toBe(true);
    expect(last().url).toBe('wss://salas.example.dev/rooms/ABCDEF?v=1');
    first.drop(); // el cierre de la vieja no afecta a la nueva
    expect(client.state).toEqual({ s: 'connecting', code: 'ABCDEF' });
  });
});

describe('RoomClient: jugadores, juego y mensajes', () => {
  test('mantiene la lista de jugadores con altas, cambios de juego y bajas', () => {
    enter();
    last().receive({ t: 'peer-joined', peer: pablo });
    last().receive({ t: 'peer-updated', peer: { ...pablo, game: hello } });
    expect(client.peers).toEqual([{ ...pablo, game: hello }]);
    last().receive({ t: 'peer-left', id: 'p1' });
    expect(client.peers).toEqual([]);
    expect(peers.slice(-3)).toEqual([[pablo], [{ ...pablo, game: hello }], []]);
  });

  test('el juego anunciado antes de entrar se envía tras la bienvenida, y los cambios al momento', () => {
    client.setGame(hello);
    enter();
    expect(last().sent).toEqual([
      { t: 'join', name: 'Samuel', appVersion: '0.2.0' },
      { t: 'game', hello },
    ]);
    client.setGame(null);
    expect(last().sent.at(-1)).toEqual({ t: 'game', hello: null });
  });

  test('al entrar, el juego va antes que lo que mande quien se entera de quién hay: sin él, los demás lo descartan', () => {
    client.setGame(hello);
    client.onPeers((all) => all.forEach((p) => client.send(p.id, 'friends-on-map', { aqui: true })));
    enter([{ ...pablo, game: hello }]);
    expect(last().sent.slice(1)).toEqual([
      { t: 'game', hello },
      { t: 'send', to: 'p1', ch: 'friends-on-map', msg: { aqui: true } },
    ]);
  });

  test('envía por el canal de una funcionalidad solo estando dentro', () => {
    expect(client.send('*', 'friend-panel', { v: 1 })).toBe(false);
    enter();
    expect(client.send('*', 'friend-panel', { v: 1 })).toBe(true);
    expect(last().sent.at(-1)).toEqual({ t: 'send', to: '*', ch: 'friend-panel', msg: { v: 1 } });
  });

  test('no envía un mensaje que el servidor rechazaría por tamaño', () => {
    enter();
    expect(client.send('*', 'friend-panel', 'x'.repeat(20_000))).toBe(false);
    expect(last().sent.at(-1)).toEqual({ t: 'join', name: 'Samuel', appVersion: '0.2.0' });
  });

  test('un mensaje que no se puede pasar a JSON no se envía y no lanza', () => {
    enter();
    const circular: Record<string, unknown> = {};
    circular.yo = circular;
    expect(client.send('*', 'x', 10n)).toBe(false);
    expect(client.send('*', 'x', circular)).toBe(false);
    expect(last().sent.at(-1)).toEqual({ t: 'join', name: 'Samuel', appVersion: '0.2.0' });
  });

  test('entrega los mensajes de los demás e ignora lo que no entiende', () => {
    const got: unknown[] = [];
    client.onMessage((from, ch, msg) => got.push({ from, ch, msg }));
    enter([pablo]);
    last().receive('basura');
    last().receive({ t: 'msg', from: 'p1' });
    last().receive({ t: 'msg', from: 'p1', ch: 'friend-panel', msg: { v: 1 } });
    expect(got).toEqual([{ from: 'p1', ch: 'friend-panel', msg: { v: 1 } }]);
    expect(client.state.s).toBe('in');
  });

  test('un oyente que falla no impide que lleguen los demás', () => {
    const got: unknown[] = [];
    client.onMessage(() => {
      throw new Error('roto');
    });
    client.onMessage((_f, _c, msg) => got.push(msg));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    enter();
    last().receive({ t: 'msg', from: 'p1', ch: 'x', msg: 1 });
    expect(got).toEqual([1]);
  });
});

describe('RoomClient: cortes y rechazos', () => {
  test('si se corta, vacía la lista y vuelve a la misma sala esperando cada vez más (hasta 30 s)', () => {
    enter([pablo]);
    last().drop();
    expect(client.state).toEqual({ s: 'reconnecting', code: 'K7QX2M', retryInMs: 1000 });
    expect(client.peers).toEqual([]);
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    expect(last().url).toBe('wss://salas.example.dev/rooms/K7QX2M?v=1');

    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      last().drop();
      const s = client.state as Extract<RoomState, { s: 'reconnecting' }>;
      waits.push(s.retryInMs);
      vi.advanceTimersByTime(s.retryInMs);
    }
    expect(waits).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });

  test('tras volver a entrar, la espera vuelve a empezar desde 1 s y se reenvía el juego', () => {
    client.setGame(hello);
    enter();
    last().drop();
    vi.advanceTimersByTime(1000);
    last().drop();
    vi.advanceTimersByTime(2000);
    last().open();
    expect(last().sent).toEqual([{ t: 'join', name: 'Samuel', appVersion: '0.2.0' }]);
    last().receive({ t: 'welcome', you: 'p9', peers: [] });
    expect(last().sent.at(-1)).toEqual({ t: 'game', hello });
    last().drop();
    expect(client.state).toEqual({ s: 'reconnecting', code: 'K7QX2M', retryInMs: 1000 });
  });

  test('si el servidor rechaza la entrada, se queda fuera con el motivo y no reintenta', () => {
    client.join('K7QX2M', 'Samuel');
    last().open();
    last().receive({ t: 'refused', reason: 'room-full' });
    expect(client.state).toEqual({ s: 'refused', code: 'K7QX2M', reason: 'room-full' });
    expect(last().closed).toBe(true);
    last().drop();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });

  test('comprueba que la conexión sigue viva: sin respuesta al ping, la da por perdida y reconecta', () => {
    enter();
    vi.advanceTimersByTime(25_000);
    expect(last().sent.at(-1)).toEqual({ t: 'ping' });
    last().receive({ t: 'pong' });
    vi.advanceTimersByTime(10_000);
    expect(client.state.s).toBe('in');

    vi.advanceTimersByTime(15_000); // siguiente ping, sin respuesta
    expect(last().sent.at(-1)).toEqual({ t: 'ping' });
    vi.advanceTimersByTime(10_000);
    expect(last().closed).toBe(true);
    expect(client.state).toEqual({ s: 'reconnecting', code: 'K7QX2M', retryInMs: 1000 });
  });

  test('si el servidor acepta pero no da la bienvenida en 15 s, la da por perdida y reintenta', () => {
    client.join('K7QX2M', 'Samuel');
    last().open();
    vi.advanceTimersByTime(14_999);
    expect(client.state.s).toBe('connecting');
    vi.advanceTimersByTime(1);
    expect(last().closed).toBe(true);
    expect(client.state).toEqual({ s: 'reconnecting', code: 'K7QX2M', retryInMs: 1000 });
  });

  test('con la bienvenida a tiempo, no hay reintento', () => {
    enter();
    vi.advanceTimersByTime(20_000);
    expect(client.state.s).toBe('in');
  });

  test('si no llega a conectar, también reintenta', () => {
    client.join('K7QX2M', 'Samuel');
    last().onerror?.({});
    last().drop();
    expect(client.state).toEqual({ s: 'reconnecting', code: 'K7QX2M', retryInMs: 1000 });
  });
});
