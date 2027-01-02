import { randomUUID } from 'node:crypto';
import { createConnection, type Socket } from 'node:net';

// es público, no un secreto
export const DISCORD_APP_ID = '1588649159018422404';
export const DISCORD_PIPES: readonly string[] = Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`);

const OP = { hello: 0, frame: 1, ping: 3, pong: 4 };
const MAX_BYTES = 1 << 20;

export interface PresenceDeps {
  appId: string;
  pid: number;
  pipes: readonly string[];
  retryMs?: number;
}

export function encode(op: number, body: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(body));
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

// nada de esto avisa si falla, porque no tener Discord es lo normal
export class DiscordPresence {
  private playing: { name?: string; since: number } | null = null;
  private socket: Socket | null = null;
  private retry: NodeJS.Timeout | undefined;

  constructor(private readonly deps: PresenceDeps) {}

  update(shown: boolean, playing: { name?: string } | null, now = Date.now()): void {
    this.playing = playing && { name: playing.name, since: this.playing?.since ?? now };
    clearTimeout(this.retry);
    if (shown && playing) {
      if (!this.socket) this.connect();
      return;
    }
    // Discord quita el estado él solo al cortarse la conexión
    const { socket } = this;
    this.socket = null;
    socket?.destroy();
  }

  private connect(i = 0): void {
    const path = this.deps.pipes[i];
    if (path === undefined) {
      this.retry = setTimeout(() => this.connect(), this.deps.retryMs ?? 15_000);
      return;
    }
    const socket = (this.socket = createConnection(path));
    let pending: Buffer = Buffer.alloc(0);
    socket.on('connect', () => socket.write(encode(OP.hello, { v: 1, client_id: this.deps.appId })));
    socket.on('data', (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      try {
        pending = this.read(socket, pending);
      } catch {
        socket.destroy();
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.connect(i + 1);
    });
  }

  private read(socket: Socket, data: Buffer): Buffer {
    while (data.length >= 8) {
      const length = data.readInt32LE(4);
      if (length < 0 || length > MAX_BYTES) throw new Error('no es Discord');
      if (data.length < 8 + length) break;
      const op = data.readInt32LE(0);
      const body = JSON.parse(data.toString('utf8', 8, 8 + length));
      data = data.subarray(8 + length);
      if (op === OP.ping) socket.write(encode(OP.pong, body));
      else if (op === OP.frame && body.evt === 'READY') this.show(socket);
    }
    return data;
  }

  private show(socket: Socket): void {
    if (this.socket !== socket || !this.playing) return;
    const { name, since } = this.playing;
    const activity = { details: name, timestamps: { start: since }, assets: { large_image: 'icon', large_text: 'SS Link' } };
    socket.write(encode(OP.frame, { cmd: 'SET_ACTIVITY', nonce: randomUUID(), args: { pid: this.deps.pid, activity } }));
  }
}
