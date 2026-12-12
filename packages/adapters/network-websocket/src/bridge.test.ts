import type { Disposable, PeerHello, RoomPeer } from '@ss-link/core';
import { describe, expect, test, vi } from 'vitest';
import { createNetworkProxy, type PortLike } from './bridge';

/** Un canal con la ventana de mentira: lo que manda el motor y lo que le llega, sin esperas. */
function fakePort() {
  const sent: unknown[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const port: PortLike = {
    postMessage: (m) => sent.push(m),
    on: (cb): Disposable => {
      listeners.add(cb);
      return { dispose: () => listeners.delete(cb) };
    },
  };
  return { port, sent, fromWindow: (m: unknown) => listeners.forEach((cb) => cb(m)) };
}

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-hgss',
  versionId: 'soul-silver-es',
  label: 'SoulSilver',
  familyWire: 1,
  features: ['friend-panel'],
};
const pablo: RoomPeer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: hello };
const ana: RoomPeer = { id: 'p2', name: 'Ana', appVersion: '0.2.0', game: null };

describe('createNetworkProxy (el puerto NETWORK en el motor)', () => {
  test('fuera de una sala no hay nadie; la lista que llega de la ventana se valida y se avisa', () => {
    const { port, fromWindow } = fakePort();
    const net = createNetworkProxy(port);
    const seen: RoomPeer[][] = [];
    net.onPeers((p) => seen.push(p));
    expect(net.peers()).toEqual([]);
    fromWindow({ t: 'room', peers: [pablo, { ...ana, name: 7 }, ana] });
    expect(net.peers()).toEqual([pablo, ana]);
    expect(seen).toEqual([[pablo, ana]]);
  });

  test('una lista que no es una lista deja la sala vacía', () => {
    const { port, fromWindow } = fakePort();
    const net = createNetworkProxy(port);
    fromWindow({ t: 'room', peers: [pablo] });
    fromWindow({ t: 'room', peers: 'basura' });
    expect(net.peers()).toEqual([]);
  });

  test('cada mensaje llega solo al canal de su funcionalidad, con quién lo envía', () => {
    const { port, fromWindow } = fakePort();
    const net = createNetworkProxy(port);
    const panel: unknown[] = [];
    const other: unknown[] = [];
    net.channel('friend-panel').on((from, msg) => panel.push({ from, msg }));
    net.channel('otra').on((from, msg) => other.push({ from, msg }));
    fromWindow({ t: 'room', peers: [pablo] });
    fromWindow({ t: 'net', from: 'p1', ch: 'friend-panel', msg: { v: 1 } });
    expect(panel).toEqual([{ from: 'p1', msg: { v: 1 } }]);
    expect(other).toEqual([]);
  });

  test('descarta mensajes de quien no está en la sala o mal formados', () => {
    const { port, fromWindow } = fakePort();
    const net = createNetworkProxy(port);
    const got: unknown[] = [];
    net.channel('friend-panel').on((from, msg) => got.push({ from, msg }));
    fromWindow({ t: 'room', peers: [pablo] });
    fromWindow({ t: 'net', from: 'p9', ch: 'friend-panel', msg: 1 });
    fromWindow({ t: 'net', from: 'p1‮', ch: 'friend-panel', msg: 1 });
    fromWindow({ t: 'net', from: 'p1', ch: 42, msg: 1 });
    fromWindow({ t: 'plugin', id: 'friend-panel', msg: 1 });
    fromWindow('basura');
    fromWindow(null);
    expect(got).toEqual([]);
  });

  test('enviar pide a la ventana que lo mande por la sala, a uno o a todos', () => {
    const { port, sent } = fakePort();
    const net = createNetworkProxy(port);
    net.channel('friend-panel').send('p1', { v: 1 });
    net.channel('friend-panel').send('*', { v: 2 });
    expect(sent).toEqual([
      { t: 'net-send', to: 'p1', ch: 'friend-panel', msg: { v: 1 } },
      { t: 'net-send', to: '*', ch: 'friend-panel', msg: { v: 2 } },
    ]);
  });

  test('un mensaje que no se puede copiar al otro proceso se descarta sin error', () => {
    const port: PortLike = { postMessage: (m) => void structuredClone(m), on: () => ({ dispose() {} }) };
    const net = createNetworkProxy(port);
    expect(() => net.channel('x').send('*', { f: () => 1 })).not.toThrow();
  });

  test('un oyente que falla no impide que lleguen los demás, y se puede dejar de escuchar', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { port, fromWindow } = fakePort();
    const net = createNetworkProxy(port);
    const got: unknown[] = [];
    net.onPeers(() => {
      throw new Error('roto');
    });
    net.channel('x').on(() => {
      throw new Error('roto');
    });
    const sub = net.channel('x').on((_from, msg) => got.push(msg));
    fromWindow({ t: 'room', peers: [pablo] });
    fromWindow({ t: 'net', from: 'p1', ch: 'x', msg: 1 });
    sub.dispose();
    fromWindow({ t: 'net', from: 'p1', ch: 'x', msg: 2 });
    expect(got).toEqual([1]);
  });
});
