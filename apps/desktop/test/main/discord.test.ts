import { randomUUID } from 'node:crypto';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { DISCORD_PIPES, DiscordPresence, encode } from '../../src/main/discord';

const pipe = () => (process.platform === 'win32' ? `\\\\?\\pipe\\${randomUUID()}` : join(tmpdir(), `${randomUUID()}.sock`));
const HELLO = encode(1, { cmd: 'DISPATCH', evt: 'READY' });

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((f) => f()));

interface Message {
  op: number;
  body: { nonce?: string; args?: { pid: number; activity: Record<string, unknown> } } & Record<string, unknown>;
}

/** Un Discord de mentira: apunta lo que recibe y contesta al saludo con `hello`. */
async function discord(path: string, hello: (socket: Socket) => void = (s) => void s.write(HELLO)) {
  const got: Message[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    socket.on('data', (data: Buffer) => {
      for (let at = 0; at < data.length;) {
        const op = data.readInt32LE(at);
        const end = at + 8 + data.readInt32LE(at + 4);
        got.push({ op, body: JSON.parse(data.toString('utf8', at + 8, end)) });
        at = end;
        if (op === 0) hello(socket);
      }
    });
  });
  await new Promise<void>((done) => server.listen(path, done));
  const close = () => {
    sockets.forEach((s) => s.destroy());
    server.close();
  };
  cleanups.push(close);
  return { got, sockets, close, activities: () => got.filter((m) => m.op === 1).map((m) => m.body.args!.activity) };
}

function presence(...pipes: string[]) {
  const p = new DiscordPresence({ appId: '42', pid: 7, pipes, retryMs: 20 });
  cleanups.push(() => p.update(false, null));
  return p;
}

test('al jugar saluda y enseña el juego, desde cuándo y el icono', async () => {
  const path = pipe();
  const d = await discord(path);
  presence(path).update(true, { name: 'Pokémon Platino' }, 1000);
  await vi.waitFor(() => expect(d.got).toHaveLength(2));
  expect(d.got).toEqual([
    { op: 0, body: { v: 1, client_id: '42' } },
    {
      op: 1,
      body: {
        cmd: 'SET_ACTIVITY',
        nonce: expect.any(String),
        args: {
          pid: 7,
          activity: { details: 'Pokémon Platino', timestamps: { start: 1000 }, assets: { large_image: 'icon', large_text: 'SS Link' } },
        },
      },
    },
  ]);
});

test('de un juego que no se reconoce no dice cuál es', async () => {
  const path = pipe();
  const d = await discord(path);
  presence(path).update(true, {});
  await vi.waitFor(() => expect(d.activities()).toHaveLength(1));
  expect(d.activities()[0]).not.toHaveProperty('details');
});

test('sin juego, o apagado en Ajustes, ni se conecta', async () => {
  const path = pipe();
  const d = await discord(path);
  const p = presence(path);
  p.update(true, null);
  p.update(false, { name: 'x' });
  await new Promise((r) => setTimeout(r, 60));
  expect(d.got).toEqual([]);
});

test('al dejar el juego se desconecta, que es lo que quita el estado, y no vuelve', async () => {
  const path = pipe();
  const d = await discord(path);
  const p = presence(path);
  p.update(true, { name: 'x' });
  await vi.waitFor(() => expect(d.activities()).toHaveLength(1));
  p.update(true, null);
  await vi.waitFor(() => expect(d.sockets.size).toBe(0));
  await new Promise((r) => setTimeout(r, 60));
  expect(d.activities()).toHaveLength(1);
});

test('apagarlo y encenderlo a mitad no pone el tiempo a cero; otro juego, sí', async () => {
  const path = pipe();
  const d = await discord(path);
  const p = presence(path);
  const starts = () => d.activities().map((a) => (a.timestamps as { start: number }).start);
  p.update(true, { name: 'x' }, 1000);
  await vi.waitFor(() => expect(starts()).toEqual([1000]));
  p.update(false, { name: 'x' }, 2000);
  p.update(true, { name: 'x' }, 3000);
  await vi.waitFor(() => expect(starts()).toEqual([1000, 1000]));
  p.update(true, null, 4000);
  p.update(true, { name: 'y' }, 5000);
  await vi.waitFor(() => expect(starts()).toEqual([1000, 1000, 5000]));
});

test('prueba los demás canales si en el primero no hay nadie', async () => {
  const path = pipe();
  const d = await discord(path);
  presence(pipe(), path).update(true, { name: 'x' });
  await vi.waitFor(() => expect(d.activities()).toHaveLength(1));
});

test('si Discord se abre después, o se cierra y vuelve, el estado sale igual', async () => {
  const path = pipe();
  presence(path).update(true, { name: 'x' });
  await new Promise((r) => setTimeout(r, 30));
  const first = await discord(path);
  await vi.waitFor(() => expect(first.activities()).toHaveLength(1));
  first.close();
  const second = await discord(path);
  await vi.waitFor(() => expect(second.activities()).toHaveLength(1));
});

test('contesta a los pings, también partidos en trozos', async () => {
  const path = pipe();
  const ping = encode(3, { a: 'ñ' });
  const d = await discord(path, (s) => {
    s.write(ping.subarray(0, 5));
    setTimeout(() => s.write(Buffer.concat([ping.subarray(5), HELLO])), 10);
  });
  presence(path).update(true, { name: 'x' });
  await vi.waitFor(() => expect(d.activities()).toHaveLength(1));
  expect(d.got[1]).toEqual({ op: 4, body: { a: 'ñ' } });
});

test.each([
  ['algo que no es JSON', Buffer.from([1, 0, 0, 0, 2, 0, 0, 0, 0x7b, 0x7b])],
  ['un null', encode(1, null)],
  ['un tamaño imposible', Buffer.from([1, 0, 0, 0, 255, 255, 255, 127])],
  ['un tamaño negativo', Buffer.from([1, 0, 0, 0, 255, 255, 255, 255])],
])('si en el canal contestan %s, sigue con el siguiente sin fallar', async (_name, answer) => {
  const [bad, good] = [pipe(), pipe()];
  await discord(bad, (s) => void s.write(answer));
  const d = await discord(good);
  presence(bad, good).update(true, { name: 'x' });
  await vi.waitFor(() => expect(d.activities()).toHaveLength(1));
});

test('los canales de Discord en Windows', () => {
  expect(DISCORD_PIPES).toHaveLength(10);
  expect(DISCORD_PIPES[0]).toBe('\\\\?\\pipe\\discord-ipc-0');
});
