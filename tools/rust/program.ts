// Lo que una herramienta espera de Node y no es un módulo: `process`, la consola, las promesas que fallan y WebSocket. Corre
// dentro del motor (QuickJS) antes que ella. Lo que sale del motor va al lanzador (launch.ts), que es quien está en Node.
import { native } from '../../apps/desktop/prototype-tauri/quickjs/globals';
import '../../apps/desktop/prototype-tauri/quickjs/buffer';
import { decode, encode } from '../../apps/desktop/prototype-tauri/wire';
import { childProcesses } from './children';
import type { FromProgram, Start, ToProgram } from './messages';

/** Lo que sabe hacer quickjs/globals.ts, y lo que se pone aquí. */
const root = globalThis as unknown as Record<string, unknown> & { __timers(): number; __waiting(): boolean; crypto: Record<string, unknown> };
const post = (m: FromProgram) => native.post(encode(m));
const pairs = native.env();
const env: Record<string, string | undefined> = {};
for (let i = 0; i < pairs.length; i += 2) env[pairs[i]] = pairs[i + 1];
const start = JSON.parse(env.SS_PROGRAM!) as Start;
for (const name of ['SS_PROGRAM', 'SS_JS']) delete env[name];
root.__pixels = true; // ver quickjs/libretro.ts

type Listener = (...a: unknown[]) => void;
const listeners = new Map<string, Listener[]>();
const tell = (event: string, ...a: unknown[]) => [...(listeners.get(event) ?? [])].forEach((cb) => cb(...a));
let ending = false;
/** Quien lo ha lanzado ya no está: no hay a quién decirle nada. */
let orphan = false;
function exit(code: number = process.exitCode ?? 0): never {
  if (!ending) {
    ending = true;
    try {
      tell('exit', code);
    } finally {
      post({ t: 'exit', code });
    }
  }
  native.halt(orphan ? 0 : 10_000);
  throw new Error('No se llega aquí');
}
const process = {
  argv: start.argv,
  execPath: start.execPath,
  execArgv: start.execArgv,
  platform: start.platform,
  env,
  exitCode: undefined as number | undefined,
  cwd: () => start.cwd,
  exit,
  on(event: string, cb: Listener) {
    listeners.set(event, [...(listeners.get(event) ?? []), cb]);
    return process;
  },
  stdout: { write: (text: string | Uint8Array) => (post({ t: 'out', text: String(text) }), true) },
  stderr: { write: (text: string | Uint8Array) => (post({ t: 'err', text: String(text) }), true) },
  ...(start.ipc && { send: (m: unknown) => (post({ t: 'ipc', m }), true) }),
};
root.process = process;

function show(x: unknown): string {
  if (typeof x === 'string') return x;
  if (x instanceof Error) return `${x.name}: ${x.message}\n${x.stack ?? ''}`.trimEnd();
  if (typeof x !== 'object' || x === null) return String(x);
  try {
    return JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? String(v) : v));
  } catch {
    return String(x);
  }
}
const line =
  (t: 'out' | 'err') =>
  (...a: unknown[]) =>
    post({ t, text: `${a.map(show).join(' ')}\n` });
root.console = { log: line('out'), info: line('out'), debug: line('out'), warn: line('err'), error: line('err') };

/** Como el de los navegadores. Solo SHA-1, que es con lo que se reconocen las ROMs. */
root.crypto.subtle = {
  async digest(name: string, data: Uint8Array): Promise<ArrayBuffer> {
    if (name !== 'SHA-1') throw new Error(`Aquí solo hay SHA-1, no ${name}`);
    native.sha1Start();
    native.sha1Update(data);
    return Buffer.from(native.sha1End(), 'hex').buffer as ArrayBuffer;
  },
};

function crash(err: unknown): never {
  console.error(err);
  return exit(1);
}
const guard =
  <A extends unknown[], R>(f: (...a: A) => R) =>
  (...a: A): R => {
    try {
      return f(...a);
    } catch (err) {
      return crash(err);
    }
  };
root.__crash = crash;

const rejected = new Map<unknown, unknown>();
root.__rejected = (promise: unknown, reason: unknown, handled: boolean) => void (handled ? rejected.delete(promise) : rejected.set(promise, reason));

const sockets = new Map<number, ProgramSocket>();
let nextSocket = 0;
/** El WebSocket estándar, con lo que usa RoomClient. Lo abre el lanzador. */
class ProgramSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 0;
  private readonly id = ++nextSocket;
  constructor(url: string) {
    sockets.set(this.id, this);
    post({ t: 'ws-open', id: this.id, url });
  }
  send(data: string | Uint8Array) {
    post({ t: 'ws-send', id: this.id, data });
  }
  close() {
    if (this.readyState < 2) this.readyState = 2;
    post({ t: 'ws-close', id: this.id });
  }
  heard(m: Extract<ToProgram, { t: 'ws' }>) {
    if (m.e === 'open') this.readyState = 1;
    if (m.e === 'close') {
      this.readyState = 3;
      sockets.delete(this.id);
    }
    if (m.e === 'open') this.onopen?.();
    else if (m.e === 'message') this.onmessage?.({ data: m.data });
    else if (m.e === 'close') this.onclose?.({ code: m.code ?? 1006, reason: '' });
    else this.onerror?.();
  }
}
root.WebSocket = ProgramSocket;

const children = childProcesses(post);
root.__children = children;

const timers = root.__timers;
let idle = 0;
Object.assign(root, {
  __open() {},
  __timers: guard(() => {
    const [failed] = rejected.values();
    if (rejected.size) crash(failed);
    // Como Node: acaba cuando ya no queda nada que lo pueda despertar. Un temporizador que se acaba de llamar también cuenta.
    const waiting = root.__waiting();
    const wait = timers();
    const alive = waiting || root.__waiting() || sockets.size > 0 || children.any() || (start.ipc && listeners.has('message'));
    idle = alive ? 0 : idle + 1;
    // Una vuelta más, por las promesas que quedaran.
    if (idle > 1) exit();
    return alive ? wait : 0;
  }),
  __message: guard((b: ArrayBuffer) => {
    const m = decode(b) as ToProgram;
    if (m.t === 'ipc') tell('message', m.m);
    else if (m.t === 'child') children.heard(m);
    else sockets.get(m.id)?.heard(m);
  }),
  __stop: guard(() => {
    orphan = true;
    tell('disconnect');
    exit();
  }),
  __done: () => false,
});
post({ t: 'started' });
