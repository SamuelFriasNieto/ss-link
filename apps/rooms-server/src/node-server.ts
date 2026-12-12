// Servidor de salas en Node (ADR 0014), sobre `ws`: para los tests de integración y para desarrollar con dos
// instancias de la app en el mismo PC. En producción las salas corren en Cloudflare (worker.ts).
import { isRoomCode } from '@ss-link/adapter-network-websocket';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { refuse, RoomLogic, type Conn } from './room';

export interface LocalServer {
  /** `ws://<host>:<puerto>`, para `RoomClient` y la opción `--rooms-url` de la app. */
  url: string;
  /** Cierra el servidor y corta a todos (se puede llamar varias veces). */
  close(): Promise<void>;
}

/** Arranca un servidor de salas. Por defecto escucha solo en este equipo y en un puerto libre. */
export async function startLocalServer(opts: { port?: number; host?: string } = {}): Promise<LocalServer> {
  const host = opts.host ?? '127.0.0.1';
  // Lo que pase de 16 KiB lo descarta la sala; lo que pase de 64 KiB corta la conexión de quien lo manda.
  const wss = new WebSocketServer({ port: opts.port ?? 0, host, maxPayload: 64 * 1024 });
  const rooms = new Map<string, { logic: RoomLogic; conns: Set<Conn> }>();

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const code = /^\/rooms\/([^/]+)$/.exec(url.pathname)?.[1] ?? '';
    const conn: Conn = { send: (text) => ws.send(text), close: (c, reason) => ws.close(c, reason), peer: null, refused: false };
    // Un frame que ws no acepta (más de 64 KiB, UTF-8 roto…) da un error: ws cierra esa conexión y close() da la baja.
    ws.on('error', () => {});
    if (!isRoomCode(code)) return refuse(conn, 'bad-code');

    let room = rooms.get(code);
    if (!room) {
      const conns = new Set<Conn>();
      room = { conns, logic: new RoomLogic(() => [...conns]) };
      rooms.set(code, room);
    }
    const r = room;
    r.conns.add(conn);
    ws.on('message', (data, isBinary) => r.logic.message(conn, isBinary ? new ArrayBuffer(0) : data.toString()));
    ws.on('close', () => {
      r.conns.delete(conn);
      r.logic.close(conn);
      if (r.conns.size === 0 && rooms.get(code) === r) rooms.delete(code); // nada queda de una sala vacía
    });
    r.logic.open(conn, url.searchParams.get('v'));
  });

  await once(wss, 'listening');
  const { port } = wss.address() as AddressInfo;
  let closing: Promise<void> | null = null;
  return {
    url: `ws://${host}:${port}`,
    close: () =>
      (closing ??= new Promise<void>((resolve) => {
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => resolve());
      })),
  };
}
