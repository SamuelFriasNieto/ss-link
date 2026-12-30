// PROTOTIPO (#544). Se carga igual en Electron y en Tauri: mira los mensajes sin tocarlos y manda las cuentas a bench.mjs.
const WARM_MS = 4000;
const SETTLE_MS = 2500;
const RUN_MS = 6000;
const BENCH = 'ws://127.0.0.1:47831';

type Counts = { at: number; busyMs: number; coreMs: number; readMs: number; reads: number; frames: number };
/** Milisegundos de cada segundo que se van en cada parte del motor. */
const share = (c: Counts[]) => {
  const [a, b] = [c[0], c.at(-1)!];
  const per = (k: keyof Counts) => ((b[k] - a[k]) * 1000) / (b.at - a.at);
  return { core: per('coreMs'), read: per('readMs'), reads: per('reads'), ts: per('busyMs') - per('coreMs') - per('readMs') };
};
const quantile = (v: number[], q: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] : null);
const summary = (v: number[]) => ({ n: v.length, p50: quantile(v, 0.5), p95: quantile(v, 0.95), p99: quantile(v, 0.99), max: quantile(v, 1) });
/** Lo que se tarda de más respecto al viaje más rápido: así no importa que los relojes no coincidan. */
const spread = (v: number[]) => {
  const least = Math.min(...v);
  return summary(v.map((x) => x - least));
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
localStorage.setItem('sslink.player', JSON.stringify({ muted: true }));

const seen = {
  transport: [] as number[],
  up: [] as number[],
  down: [] as number[],
  socket: [] as number[],
  engine: [] as number[],
  refresh: [] as number[],
  imageGap: [] as number[],
  audioGap: [] as number[],
  real: [] as number[],
  counts: [] as Counts[],
  errors: [] as string[],
  bytes: 0,
  distinct: new Set<number>(),
};
const clear = () =>
  Object.assign(seen, {
    transport: [],
    up: [],
    down: [],
    socket: [],
    engine: [],
    refresh: [],
    imageGap: [],
    audioGap: [],
    real: [],
    counts: [],
    bytes: 0,
    distinct: new Set(),
  });

const contexts: AudioContext[] = [];
const Real = window.AudioContext;
window.AudioContext = class extends Real {
  constructor(o?: AudioContextOptions) {
    super(o);
    contexts.push(this);
  }
};

/** Cuándo se mandó cada refresco, por su hora. */
const sent = new Map<number, number>();
const post = MessagePort.prototype.postMessage;
let refreshed = 0;
const orders: string[] = [];
MessagePort.prototype.postMessage = function (this: MessagePort, m: { t?: string; at?: number }, ...rest: []) {
  if (m?.t === 'refresh') {
    const now = performance.now();
    if (refreshed) seen.refresh.push(now - refreshed);
    refreshed = now;
    sent.set(m.at!, now);
    if (sent.size > 500) sent.delete(sent.keys().next().value!);
  }
  if (m?.t === 'playback') orders.push(`${Math.round(performance.now())} ${JSON.stringify(m)}`);
  return post.call(this, m, ...rest);
} as typeof post;

type Game = { now: { free: boolean | object; place: object | null } };
let driven: ((m: { game?: Game; error?: string }) => void) | null = null;
const drive = (port: MessagePort, frames: number, buttons: number) =>
  new Promise<{ game?: Game; error?: string }>((r) => {
    driven = r;
    port.postMessage({ t: 'drive', id: 1, frames, state: { buttons, pointer: { x: 0, y: 0, pressed: false } } });
  });
/** Pulsa A hasta que el personaje se puede mover. Sin partida, no llega: se mide el título. */
async function enter(port: MessagePort): Promise<boolean> {
  port.postMessage({ t: 'playback', speed: 5, normalSound: true });
  if (!(await drive(port, 0, 0)).game) return false; // un juego que la app no conoce: Start podría cerrarlo
  for (let i = 0; i < 90; i++) {
    if ((await drive(port, 0, 0)).game?.now.free === true) return true;
    await drive(port, 8, i % 2 ? 1 << 8 : 1 << 3);
    await drive(port, 40, 0);
  }
  return false;
}
let imageAt = 0;
let audioAt = 0;
function look(m: {
  t: string;
  forAt: number;
  engineMs: number;
  upWall: number;
  downWall: number;
  pipeWall?: number;
  wireBytes?: number;
  rgba: ArrayBuffer;
  real: number;
  message: string;
  counts: Counts;
  game?: Game;
  error?: string;
}) {
  const now = performance.now();
  if (m.t === 'frame') {
    const from = sent.get(m.forAt);
    if (from !== undefined) {
      seen.transport.push(now - from - m.engineMs);
      seen.up.push(m.upWall - performance.timeOrigin - from);
      if (m.pipeWall) seen.socket.push(m.pipeWall - m.downWall);
      seen.down.push(performance.timeOrigin + now - m.downWall);
    }
    seen.engine.push(m.engineMs);
    if (imageAt) seen.imageGap.push(now - imageAt);
    imageAt = now;
    seen.bytes = Math.max(seen.bytes, m.wireBytes ?? m.rgba.byteLength);
    // Que las imágenes son de verdad y cambian: una suma barata de cada una.
    let sum = 0;
    const px = new Uint32Array(m.rgba);
    for (let i = 0; i < px.length; i += 97) sum = (sum * 31 + px[i]) >>> 0;
    seen.distinct.add(sum);
  } else if (m.t === 'audio') {
    if (audioAt) seen.audioGap.push(now - audioAt);
    audioAt = now;
  } else if (m.t === 'speed') {
    seen.real.push(m.real);
    seen.counts.push(m.counts);
  } else if (m.t === 'driven') driven?.(m);
  else if (m.t === 'error') seen.errors.push(m.message);
}

window.addEventListener('message', (e) => {
  if (e.data !== 'engine-port') return;
  const port = e.ports[0];
  port.addEventListener('message', (ev) => look(ev.data));
  void run(port).catch((err) => seen.errors.push(String(err)));
});

async function run(port: MessagePort) {
  const bench = new WebSocket(BENCH);
  const open = await new Promise<boolean>((r) => {
    bench.onopen = () => r(true);
    bench.onerror = () => r(false);
  });
  if (!open) return; // abierta a mano, sin bench.mjs: solo se juega
  await wait(WARM_MS);
  const free = await enter(port);
  const phases = [];
  for (const speed of [1, 5]) {
    port.postMessage({ t: 'playback', speed, normalSound: true });
    bench.send(JSON.stringify({ start: speed })); // el muestreo de procesos carga el PC: acaba antes de medir
    await wait(SETTLE_MS);
    clear();
    await wait(RUN_MS);
    phases.push({
      speed,
      real: seen.real,
      share: share(seen.counts),
      images: seen.imageGap.length / (RUN_MS / 1000),
      distinct: seen.distinct.size,
      bytes: seen.bytes,
      transportMs: summary(seen.transport),
      upMs: spread(seen.up),
      downMs: spread(seen.down),
      socketMs: spread(seen.socket),
      engineMs: summary(seen.engine),
      refreshMs: summary(seen.refresh),
      imageGapMs: summary(seen.imageGap),
      audioGapMs: summary(seen.audioGap),
      audioLate: seen.audioGap.filter((g) => g > 70).length,
    });
    bench.send(JSON.stringify({ end: speed }));
  }
  const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
  bench.send(
    JSON.stringify({
      done: true,
      free,
      phases,
      errors: seen.errors,
      orders,
      visible: document.visibilityState,
      sound: contexts.map((c) => c.state),
      focused: document.hasFocus(),
      agent: navigator.userAgent,
      picture: canvas?.toDataURL('image/png'),
    }),
  );
}
