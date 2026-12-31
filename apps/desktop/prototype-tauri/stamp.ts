// PROTOTIPO (#544). Apunta en cada imagen lo que ha tardado el motor desde que le llegó el refresco que la pide.
// La ventana lo resta del viaje completo: queda el transporte, sin comparar relojes de dos procesos.
type Listener = (e: { data: unknown }) => void;
interface Port {
  on(event: 'message', cb: Listener): void;
  postMessage(m: unknown): void;
}

/** Desde que arrancó el motor. `busyMs`: lo que tarda en atender los mensajes de la ventana, con todo dentro. */
export const counts = { busyMs: 0, coreMs: 0, readMs: 0, frames: 0, reads: 0, soundMs: 0, maxMs: 0 };

export function stamped<P extends Port>(port: P): P {
  let at = 0;
  let arrived = 0;
  /** Hora de pared: entre procesos solo vale para ver cuánto varía, no cuánto tarda. */
  const wall = () => performance.timeOrigin + performance.now();
  let arrivedWall = 0;
  const on = port.on.bind(port);
  port.on = (event, cb) =>
    on(event, (e) => {
      const m = e.data as { t: string; at: number };
      const t = performance.now();
      if (m.t === 'refresh') [at, arrived, arrivedWall] = [m.at, t, wall()];
      cb(e);
      const ms = performance.now() - t;
      counts.busyMs += ms;
      counts.maxMs = Math.max(counts.maxMs, ms);
    });
  const post = port.postMessage.bind(port);
  port.postMessage = (m: unknown) => {
    const x = m as { t: string; counts?: unknown; forAt?: number; engineMs?: number; upWall?: number; downWall?: number };
    if (x.t === 'frame') Object.assign(x, { forAt: at, engineMs: performance.now() - arrived, upWall: arrivedWall, downWall: wall() });
    if (x.t === 'speed') {
      x.counts = { ...counts, at: performance.now() };
      counts.maxMs = 0;
    }
    post(m);
  };
  return port;
}
