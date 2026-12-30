// PROTOTIPO (#544). Va dentro del motor, en lugar de stamp.ts, para comparar dos motores (compara.mjs). El juego solo avanza
// los fotogramas que se le piden y la hora la marcan ellos, no el PC: con las mismas órdenes, dos motores iguales dejan lo mismo.
import { createHash } from 'node:crypto';
import { LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { encode } from '../wire';

type Listener = (e: { data: unknown }) => void;
interface Port {
  on(event: 'message', cb: Listener): void;
  postMessage(m: unknown): void;
}
interface Order {
  t: string;
  frames: number;
  state: { buttons: number };
  memory?: boolean;
}
export const counts = { busyMs: 0, coreMs: 0, readMs: 0, frames: 0, reads: 0, soundMs: 0, maxMs: 0 };

const START = Date.UTC(2026, 11, 30, 12);
const CHUNK = 1 << 16;
/** Azahar deja aquí, en la memoria del sonido, restos de la memoria del PC sin inicializar: dependen del proceso, no del juego. */
const DIRTY = { chunks: [0x1ff5_0000, 0x1ff7_0000], from: 0x804, to: 0x820 };
let ms = 1000 / 60;
let pulses = 0;
let left = 0;
let played = 0;
let order: Order | null = null;
let tell: Listener = () => {};
let post: (m: unknown) => void = () => {};

performance.now = () => pulses * ms;
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a: []) {
    super(...((a.length ? a : [START + pulses * ms]) as []));
  }
  static override now() {
    return Math.floor(START + pulses * ms);
  }
} as DateConstructor;
let seed = 1;
Math.random = () => (seed = (seed * 48271) % 0x7fffffff) / 0x7fffffff;

const sha = (parts: Uint8Array[]) => {
  const h = createHash('sha1');
  for (const p of parts) h.update(p);
  return h.digest('hex').slice(0, 12);
};
const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength).slice();
let sound: Uint8Array[] = [];
let said: { id: string; msg: string }[] = [];
let game: unknown;

const real = LibretroEmulator.prototype;
const { runFrame, onAudio } = real;
real.onAudio = function (cb) {
  onAudio.call(this, (s) => {
    sound.push(bytes(s));
    cb(s);
  });
};
real.runFrame = function () {
  if (!left) return; // parado hasta la orden siguiente
  left--;
  runFrame.call(this, left === 0); // solo se ve el último
  played++;
  if (left) return;
  const memory: Record<string, string> = {};
  if (order?.memory) {
    const { name } = this.regions()[0];
    for (const z of this.zones()) {
      for (let at = 0; at < z.length; at += CHUNK) {
        const v = this.read(name, { address: z.address + at, length: Math.min(CHUNK, z.length - at) });
        const raw = v && DIRTY.chunks.includes(z.address + at) ? v.raw.slice().fill(0, DIRTY.from, DIRTY.to) : v?.raw;
        memory[(z.address + at).toString(16)] = raw ? sha([raw]) : 'no se lee';
      }
    }
  }
  tell({ data: { t: 'drive', id: 0, frames: 0, state: order!.state } }); // contesta en el acto con lo que lee el motor
  post({ t: 'quieto', at: played, memory, sound: sha(sound), samples: sound.reduce((n, s) => n + s.length, 0), said, game });
  sound = [];
  said = [];
};

/** Hace de pantalla: un refresco por fotograma, sin esperar. */
function pulse() {
  if (!left) return;
  pulses++;
  tell({ data: { t: 'refresh', at: pulses * ms } });
  setImmediate(pulse);
}

export function stamped<P extends Port>(port: P): P {
  const on = port.on.bind(port);
  port.on = (event, cb) => {
    tell = cb;
    on(event, (e) => {
      const m = e.data as Order;
      if (m.t !== 'juega') return cb(e);
      order = m;
      cb({ data: { t: 'input', state: m.state } });
      left = m.frames;
      pulse();
    });
  };
  post = port.postMessage.bind(port);
  port.postMessage = (m: unknown) => {
    const x = m as { t: string; id: string; msg: unknown; game: unknown; av: { fps: number }; at: number };
    if (x.t === 'driven') {
      game = x.game;
      return;
    }
    if (x.t === 'audio' || x.t === 'speed') return;
    if (x.t === 'av') ms = 1000 / x.av.fps;
    if (x.t === 'plugin') {
      const b = encode(x);
      said.push({ id: x.id, msg: b.length > 300 ? sha([b]) : new TextDecoder().decode(b.subarray(4)) });
    }
    if (x.t === 'frame') {
      x.at = played;
      tell({ data: { t: 'frame-ack' } });
    }
    post(m);
  };
  return port;
}
