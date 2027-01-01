// Lo que usan sidecar-parent.ts y link.test.ts de `ws`, que no trae tipos.
declare module 'ws' {
  export interface Socket {
    on(event: 'message', cb: (raw: Buffer) => void): void;
    on(event: 'close', cb: () => void): void;
    send(data: Uint8Array): void;
    close(code?: number): void;
    terminate(): void;
  }
  type Verify = ((info: { req: { url?: string } }) => boolean) | ((info: unknown, answer: (yes: boolean) => void) => void);
  export class WebSocketServer {
    constructor(options: { host: string; port: number; perMessageDeflate?: boolean; verifyClient: Verify });
    on(event: 'listening', cb: () => void): void;
    on(event: 'connection', cb: (socket: Socket) => void): void;
    once(event: 'connection', cb: (socket: Socket) => void): void;
    address(): { port: number };
    readonly clients: Set<Socket>;
    close(): void;
  }
}
