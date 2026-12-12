import { afterEach, describe, expect, test } from 'vitest';
import { WebSocketServer } from 'ws';
import { checkServer } from './accepts';
import { startLocalServer } from './node-server';

const closers: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

/** Un servidor que contesta siempre lo mismo a quien se presenta. */
async function fake(reply: string | null) {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((r) => server.once('listening', r));
  closers.push(() => server.close());
  server.on('connection', (ws) => ws.on('message', () => reply !== null && ws.send(reply)));
  return `ws://127.0.0.1:${(server.address() as { port: number }).port}`;
}

describe('checkServer', () => {
  test('el servidor de este repositorio deja entrar a esta app', async () => {
    const server = await startLocalServer();
    closers.push(() => server.close());
    expect(await checkServer(server.url)).toBeNull();
  });

  test('si el servidor publicado es más antiguo que la app, dice que hay que publicarlo antes', async () => {
    expect(await checkServer(await fake(JSON.stringify({ t: 'refused', reason: 'server-too-old' })))).toMatch(/server-too-old.*publica antes el servidor/i);
  });

  test('si cierra sin contestar, lo dice sin esperar al límite', async () => {
    const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise((r) => server.once('listening', r));
    closers.push(() => server.close());
    server.on('connection', (ws) => ws.on('message', () => ws.close()));
    const start = Date.now();
    expect(await checkServer(`ws://127.0.0.1:${(server.address() as { port: number }).port}`, 4000)).toMatch(/ha cerrado/);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  test('si no contesta o no existe, tampoco vale', async () => {
    expect(await checkServer(await fake(null), 300)).toMatch(/no contesta/);
    expect(await checkServer('ws://127.0.0.1:1', 2000)).toMatch(/no contesta/);
  });
});
