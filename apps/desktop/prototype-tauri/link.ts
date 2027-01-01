// PROTOTIPO (#548). La conexión de la ventana con Rust: un WebSocket que, si se corta, se vuelve a abrir. Android se las
// corta a una app que lleva un rato en segundo plano, y el juego se quedaba con la imagen fija y sin guardar.
type Bytes = Uint8Array<ArrayBuffer>;
export interface Link {
  send(data: Bytes): void;
  open(): boolean;
}

/** Lo que dice Rust al cerrar porque ha acabado: no hay a quién volver. Un corte no dice nada, y llega como 1006. */
const ENDED = 1000;
/** Si Rust ya no está (se ha caído), se deja de llamar. Quien lo abrió lo ve por su lado. */
const CALLS = 20;
const BETWEEN_CALLS_MS = 100;

export async function link(url: string, heard: (data: ArrayBuffer) => void): Promise<Link> {
  let socket: WebSocket | null = null;
  /** Lo dicho sin conexión, en orden. Null: ya no va a volver. */
  let unsaid: Bytes[] | null = [];
  const call = () =>
    new Promise<void>((ok, fail) => {
      const next = new WebSocket(url);
      next.binaryType = 'arraybuffer';
      next.onmessage = (e: MessageEvent<ArrayBuffer>) => heard(e.data);
      next.onerror = () => fail(new Error('No se pudo hablar con la app'));
      next.onopen = () => {
        socket = next;
        next.onclose = (e) => {
          socket = null;
          if (e.code === ENDED) unsaid = null;
          else void again();
        };
        for (const data of unsaid?.splice(0) ?? []) next.send(data);
        ok();
      };
    });
  const again = async () => {
    for (let i = 0; i < CALLS; i++) {
      try {
        return await call();
      } catch {
        await new Promise((r) => setTimeout(r, BETWEEN_CALLS_MS));
      }
    }
    unsaid = null;
  };
  await call();
  return {
    send: (data) => (socket?.readyState === WebSocket.OPEN ? socket.send(data) : void unsaid?.push(data)),
    open: () => socket !== null,
  };
}
