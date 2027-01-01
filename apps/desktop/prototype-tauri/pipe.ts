// PROTOTIPO (#544). Une el WebSocket del motor con el MessagePort de la ventana. Corre en la ventana o en un Worker.
import { link } from './link';
import { decode, encode } from './wire';

export async function pipe(url: string, port: MessagePort): Promise<void> {
  const socket = await link(url, (data) => {
    const wall = performance.timeOrigin + performance.now();
    const m = decode(data) as { rgba?: ArrayBuffer; samples?: ArrayBuffer; pipeWall?: number; wireBytes?: number };
    m.pipeWall = wall;
    m.wireBytes = data.byteLength;
    port.postMessage(
      m,
      [m.rgba, m.samples].filter((b) => b !== undefined),
    );
  });
  port.onmessage = (e) => socket.send(encode(e.data));
}
