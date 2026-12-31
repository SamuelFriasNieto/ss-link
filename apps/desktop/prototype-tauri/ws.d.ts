// Lo que usa sidecar-parent.ts de `ws`, que no trae tipos.
declare module 'ws' {
  export interface Socket {
    on(event: 'message', cb: (raw: Buffer) => void): void;
    on(event: 'close', cb: () => void): void;
    send(data: Uint8Array): void;
  }
  export class WebSocketServer {
    constructor(options: { host: string; port: number; perMessageDeflate: boolean; verifyClient(info: { req: { url?: string } }): boolean });
    on(event: 'listening', cb: () => void): void;
    once(event: 'connection', cb: (socket: Socket) => void): void;
    address(): { port: number };
  }
}
