import { RoomClient } from '@ss-link/adapter-network-websocket';
import type { PeerHello } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { startLocalServer, type LocalServer } from './node-server';

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
  versionId: 'soul-silver-es',
  label: 'SoulSilver',
  familyWire: 1,
  features: ['friend-panel'],
};

/** Espera a que se cumpla la condición (como mucho 3 s). */
async function until(cond: () => boolean): Promise<void> {
  const end = Date.now() + 3000;
  while (!cond()) {
    if (Date.now() > end) throw new Error('No se cumplió a tiempo');
    await new Promise((r) => setTimeout(r, 10));
  }
}

let server: LocalServer;
const clients: RoomClient[] = [];
const client = () => {
  const c = new RoomClient({ serverUrl: server.url, appVersion: '0.2.0', locale: 'es' });
  clients.push(c);
  return c;
};

beforeEach(async () => {
  server = await startLocalServer();
});
afterEach(async () => {
  clients.splice(0).forEach((c) => c.leave());
  await server.close();
});

describe('servidor local de salas', () => {
  test('dos jugadores en la misma sala se ven, se anuncian el juego y se hablan', async () => {
    const samuel = client();
    const pablo = client();
    const got: unknown[] = [];
    pablo.onMessage((from, ch, msg) => got.push({ from, ch, msg }));

    samuel.join('K7QX2M', 'Samuel');
    await until(() => samuel.state.s === 'in');
    pablo.join('k7q-x2m', 'Pablo');
    await until(() => pablo.state.s === 'in' && samuel.peers.length === 1);
    expect(samuel.peers.map((p) => p.name)).toEqual(['Pablo']);
    expect(pablo.peers.map((p) => p.name)).toEqual(['Samuel']);

    samuel.setGame(hello);
    await until(() => pablo.peers[0]?.game !== null);
    expect(pablo.peers[0].game).toEqual(hello);

    samuel.send('*', 'friend-panel', { v: 1, hola: 'qué tal' });
    await until(() => got.length === 1);
    const samuelId = (samuel.state as { you: string }).you;
    expect(got).toEqual([{ from: samuelId, ch: 'friend-panel', msg: { v: 1, hola: 'qué tal' } }]);

    pablo.leave();
    await until(() => samuel.peers.length === 0);
  });

  test('las salas están separadas', async () => {
    const a = client();
    const b = client();
    a.join('AAAAAA', 'Ana');
    b.join('BBBBBB', 'Bea');
    await until(() => a.state.s === 'in' && b.state.s === 'in');
    await new Promise((r) => setTimeout(r, 50));
    expect(a.peers).toEqual([]);
    expect(b.peers).toEqual([]);
  });

  test('una dirección sin un código válido se rechaza con el motivo', async () => {
    const ws = new WebSocket(`${server.url}/rooms/ABC0?v=1`);
    const got: string[] = [];
    ws.onmessage = (e) => got.push(String(e.data));
    await until(() => got.length === 1);
    expect(JSON.parse(got[0])).toEqual({ t: 'refused', reason: 'bad-code' });
  });

  test('con 8 dentro, el noveno es rechazado y nadie llega a verlo', async () => {
    const eight = Array.from({ length: 8 }, () => client());
    const lists: string[][] = [];
    eight[0].onPeers((p) => lists.push(p.map((x) => x.name)));
    eight.forEach((c, i) => c.join('K7QX2M', `J${i}`));
    await until(() => eight.every((c) => c.state.s === 'in') && eight[0].peers.length === 7);
    const ninth = client();
    ninth.join('K7QX2M', 'Noveno');
    await until(() => ninth.state.s === 'refused');
    await new Promise((r) => setTimeout(r, 100));
    expect(ninth.state).toMatchObject({ reason: 'room-full' });
    expect(lists.some((l) => l.includes('Noveno'))).toBe(false);
  });

  test('un mensaje que el servidor no acepta (más de 64 KiB) echa solo a quien lo manda', async () => {
    const samuel = client();
    samuel.join('K7QX2M', 'Samuel');
    await until(() => samuel.state.s === 'in');
    const raw = new WebSocket(`${server.url}/rooms/K7QX2M?v=1`);
    raw.onopen = () => raw.send(JSON.stringify({ t: 'join', name: 'Bruto', appVersion: '0.2.0' }));
    await until(() => samuel.peers.length === 1);
    raw.send('x'.repeat(70 * 1024));
    await until(() => samuel.peers.length === 0);
    const pablo = client();
    pablo.join('K7QX2M', 'Pablo');
    await until(() => pablo.state.s === 'in' && samuel.peers.length === 1);
  });

  test('si el servidor cae, el cliente pasa a reconectar', async () => {
    const samuel = client();
    samuel.join('K7QX2M', 'Samuel');
    await until(() => samuel.state.s === 'in');
    await server.close();
    await until(() => samuel.state.s === 'reconnecting');
  });
});
