// PROTOTIPO (#544). Hace de Electron para entry.ts, que no cambia. Los mensajes van y vienen por Rust.
import { stamped } from '../stamp';
import { decode, encode } from '../wire';
import { native } from './globals';
import { FRAME } from './libretro';

type Listener = (e: { data: unknown; ports?: unknown[] }) => void;
const root = globalThis as unknown as Record<string, unknown> & { process: Record<string, unknown> };
const toEngine: Listener[] = [];
const fromWindow: Listener[] = [];
const tell = (data: unknown, ports: unknown[] = []) => toEngine.forEach((cb) => cb({ data, ports }));
/** Suelto (los tests y las medidas) lleva su juego en la configuración; si no, lo manda el proceso principal (electron.ts). */
const { rom, data, cores } = JSON.parse(native.config) as { rom?: string; data: string; cores: string };
const port = stamped({
  on: (_e: 'message', cb: Listener) => void fromWindow.push(cb),
  start() {},
  postMessage(m: unknown) {
    const f = m as { t: string; rgba: unknown; width: number; height: number };
    if (f.t === 'frame' && f.rgba === FRAME) native.postFrame(JSON.stringify({ ...f, rgba: { $bin: 'ArrayBuffer', n: f.width * f.height * 4 } }));
    else native.post(encode(m));
  },
});
let done = false;
root.process.parentPort = {
  on: (_e: string, cb: Listener) => void toEngine.push(cb),
  postMessage(m: { t: string }) {
    if (m.t === 'stopped') done = true;
    if (rom === undefined) native.host(JSON.stringify(m));
    else if (!done) native.log(`motor: ${JSON.stringify(m)}`); // no con console: el motor lo vigila
  },
};
Object.assign(root, {
  __open(resolution: number) {
    if (rom === undefined) return;
    tell({ t: 'config', cores, system: `${data}/system`, saves: `${data}/saves`, storageRoot: data, resolution, locale: 'es' });
    tell({ t: 'port' }, [port]);
    tell({ t: 'load', romPath: rom });
  },
  __host(json: string) {
    const m = JSON.parse(json) as { t: string };
    tell(m, m.t === 'port' ? [port] : []);
  },
  __message(b: ArrayBuffer) {
    const data = decode(b);
    for (const cb of fromWindow) cb({ data });
  },
  /** La ventana se ha ido. Quien lo manda ya dirá qué hacer; suelto, se acaba. */
  __closed: () => {
    if (rom !== undefined) tell({ t: 'stop' });
  },
  __stop: () => tell({ t: 'stop' }),
  __done: () => done,
});
