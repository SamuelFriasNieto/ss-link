// PROTOTIPO (#544). Hace de Electron para el motor, sin cambiar su código: un `parentPort` falso, y la ventana por un
// WebSocket local. Vale en Bun y en Node.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { stamped } from './stamp';
import { decode, encode } from './wire';

type Listener = (e: { data: unknown; ports?: unknown[] }) => void;
const { SS_ROM: rom, SS_DATA: data, SS_CORES: cores } = process.env;
if (!rom || !data || !cores) throw new Error('Faltan SS_ROM, SS_DATA o SS_CORES');
for (const d of ['system', 'saves']) mkdirSync(join(data, d), { recursive: true });

const toEngine: Listener[] = [];
const tell = (m: unknown, ports: unknown[] = []) => toEngine.forEach((cb) => cb({ data: m, ports }));
Object.defineProperty(process, 'parentPort', {
  value: {
    on: (_e: 'message', cb: Listener) => void toEngine.push(cb),
    postMessage(m: { t: string }) {
      if (m.t === 'stopped') process.exit(0);
      process.stderr.write(`motor: ${JSON.stringify(m)}\n`); // no con console: el motor lo vigila
    },
  },
});

// Solo este equipo, y solo quien sepa la clave: cualquier página web puede intentar abrir un WebSocket a 127.0.0.1.
const token = randomBytes(16).toString('hex');
const server = new WebSocketServer({
  host: '127.0.0.1',
  port: 0,
  perMessageDeflate: false,
  verifyClient: ({ req }: { req: { url?: string } }) => req.url === `/${token}`,
});
server.on('listening', () => console.log(JSON.stringify({ port: (server.address() as { port: number }).port, token, worker: process.env.SS_WORKER !== '0' })));
server.once('connection', (socket) => {
  const port = stamped({
    on(_e: 'message', cb: (e: { data: unknown }) => void) {
      socket.on('message', (raw: Buffer) => cb({ data: decode(new Uint8Array(raw).buffer) }));
    },
    start() {},
    postMessage: (m: unknown) => socket.send(encode(m)),
  });
  tell({ t: 'config', cores, system: join(data, 'system'), saves: join(data, 'saves'), storageRoot: data, resolution: 1, locale: 'es' });
  tell({ t: 'port' }, [port]);
  tell({ t: 'load', romPath: rom });
  socket.on('close', () => tell({ t: 'stop' }));
});
// Si la app de Rust muere, su extremo de la entrada se cierra: guardar y salir.
process.stdin.resume();
process.stdin.on('end', () => tell({ t: 'stop' }));
