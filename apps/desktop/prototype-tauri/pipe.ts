// PROTOTIPO (#544). Une el WebSocket del motor con el MessagePort de la ventana. Corre en la ventana o en un Worker.
import { decode, encode } from './wire';

export function pipe(url: string, port: MessagePort): Promise<void> {
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  socket.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    const wall = performance.timeOrigin + performance.now();
    const m = decode(e.data) as { rgba?: ArrayBuffer; samples?: ArrayBuffer; pipeWall?: number; wireBytes?: number };
    m.pipeWall = wall;
    m.wireBytes = e.data.byteLength;
    port.postMessage(
      m,
      [m.rgba, m.samples].filter((b) => b !== undefined),
    );
  };
  port.onmessage = (e) => socket.send(encode(e.data));
  return new Promise((ok, fail) => {
    socket.onopen = () => ok();
    socket.onerror = () => fail(new Error('No se pudo hablar con el motor'));
  });
}
