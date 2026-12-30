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
let done = false;
root.process.parentPort = {
  on: (_e: string, cb: Listener) => void toEngine.push(cb),
  postMessage(m: { t: string }) {
    if (m.t === 'stopped') done = true;
    else native.log(`motor: ${JSON.stringify(m)}`); // no con console: el motor lo vigila
  },
};
Object.assign(root, {
  __open(json: string) {
    const { rom, data, cores, resolution } = JSON.parse(json);
    const port = stamped({
      on: (_e: 'message', cb: Listener) => void fromWindow.push(cb),
      start() {},
      postMessage(m: unknown) {
        const f = m as { t: string; rgba: unknown; width: number; height: number };
        if (f.t === 'frame' && f.rgba === FRAME) native.postFrame(JSON.stringify({ ...f, rgba: { $bin: 'ArrayBuffer', n: f.width * f.height * 4 } }));
        else native.post(encode(m));
      },
    });
    tell({ t: 'config', cores, system: `${data}/system`, saves: `${data}/saves`, storageRoot: data, resolution, locale: 'es' });
    tell({ t: 'port' }, [port]);
    tell({ t: 'load', romPath: rom });
  },
  __message(b: ArrayBuffer) {
    const data = decode(b);
    for (const cb of fromWindow) cb({ data });
  },
  __stop: () => tell({ t: 'stop' }),
  __done: () => done,
});
