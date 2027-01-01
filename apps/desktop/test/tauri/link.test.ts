// @vitest-environment node
import { afterEach, expect, test } from 'vitest';
import { type Socket, WebSocketServer } from 'ws';
import { link } from '../../prototype-tauri/link';

const servers: WebSocketServer[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    for (const c of s.clients) c.terminate();
    s.close();
  }
});

async function motor() {
  const heard: string[] = [];
  const windows: Socket[] = [];
  // La segunda vez tarda un poco en contestar: así hay un rato sin conexión.
  const verifyClient = (_: unknown, answer: (yes: boolean) => void) => void setTimeout(() => answer(true), windows.length ? 60 : 0);
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0, verifyClient });
  servers.push(server);
  await new Promise<void>((ok) => server.on('listening', ok));
  server.on('connection', (socket: Socket) => {
    windows.push(socket);
    socket.on('message', (m) => heard.push(String(m)));
  });
  return { url: `ws://127.0.0.1:${server.address().port}`, heard, windows };
}

const until = async (what: () => boolean) => {
  for (const end = Date.now() + 3000; !what(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() > end) throw new Error('no llega');
};
const bytes = (text: string) => new Uint8Array(new TextEncoder().encode(text));
const text = (data: ArrayBuffer) => new TextDecoder().decode(data);

// Android se las corta a una app que lleva un rato en segundo plano, y el juego se quedaba con la imagen fija.
test('si se corta la conexión se abre otra, y lo que se dijo mientras tanto llega', async () => {
  const { url, heard, windows } = await motor();
  const got: string[] = [];
  const socket = await link(url, (data) => got.push(text(data)));
  socket.send(bytes('antes'));
  await until(() => heard.length === 1);
  windows[0].terminate();
  await until(() => !socket.open());
  socket.send(bytes('durante'));
  await until(() => heard.length === 2);
  windows[1].send(bytes('hola otra vez'));
  await until(() => got.length === 1);
  expect({ heard, got }).toEqual({ heard: ['antes', 'durante'], got: ['hola otra vez'] });
});

test('si es el motor quien la cierra, porque ha acabado, no se abre otra', async () => {
  const { url, windows } = await motor();
  const socket = await link(url, () => {});
  windows[0].close(1000);
  await until(() => !socket.open());
  socket.send(bytes('ya no hay nadie')); // no falla
  await new Promise((r) => setTimeout(r, 400));
  expect(windows).toHaveLength(1);
});

test('sin motor, falla', async () => {
  await expect(link('ws://127.0.0.1:1', () => {})).rejects.toThrow();
});
