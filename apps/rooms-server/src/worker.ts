// Servidor de salas en Cloudflare (ADR 0014): un Worker que enruta cada sala a su Durable Object
// (`idFromName(código)`), con la API de hibernación de WebSocket. Los datos de cada jugador viven en el
// attachment de su socket; cuando sale el último, no queda nada guardado.
import { isRoomCode, type RefuseReason } from '@ss-link/adapter-network-websocket';
import { parseRoomPeer } from '@ss-link/core';
import { refuse, RoomLogic, type Conn, type PeerState } from './room';
import { census, sendStats, tellCensus, type StatsEnv, type Stub } from './stats';

export { CensusObject } from './stats';

/** Lo que usamos de un WebSocket de Cloudflare aceptado con hibernación. */
export interface HibernatableSocket {
  send(text: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(v: unknown): void;
  deserializeAttachment(): unknown;
}

/** Lo que usamos del estado de un Durable Object. */
export interface RoomObjectState {
  acceptWebSocket(ws: HibernatableSocket): void;
  getWebSockets(): HibernatableSocket[];
  setWebSocketAutoResponse?(pair: unknown): void;
  id?: { toString(): string };
  waitUntil?(work: Promise<unknown>): void;
}

interface Env {
  ROOMS: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
}

// Globales del entorno de Workers (no existen en Node).
interface WorkerSocket extends HibernatableSocket {
  accept(): void;
}
declare const WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };
declare const WebSocketRequestResponsePair: { new (request: string, response: string): unknown } | undefined;

export type Route = { room: string } | { refuse: RefuseReason } | { health: true } | { notFound: true };

/** A dónde va una petición: `/rooms/<código>` es una sala; `/`, la comprobación de que el servidor está vivo. */
export function route(url: URL): Route {
  if (url.pathname === '/') return { health: true };
  const m = /^\/rooms\/([^/]*)$/.exec(url.pathname);
  if (!m) return { notFound: true };
  return isRoomCode(m[1]) ? { room: m[1] } : { refuse: 'bad-code' };
}

/** Respuesta de cambio a WebSocket (101), que solo existe en Workers. */
const upgrade = (client: WorkerSocket) => new Response(null, { status: 101, webSocket: client } as ResponseInit);

/** El Durable Object de una sala. */
export class RoomObject {
  private readonly conns = new WeakMap<HibernatableSocket, Conn>();
  private readonly logic: RoomLogic;
  /** Siempre el mismo enlace mientras funcione: Cloudflare solo guarda el orden de los avisos dentro de uno. */
  private census: Stub | null = null;

  constructor(
    private readonly state: RoomObjectState,
    private readonly env: StatsEnv = {},
  ) {
    this.logic = new RoomLogic(() => this.state.getWebSockets().map((ws) => this.conn(ws)));
    // Los ping se responden sin despertar al objeto: no gastan peticiones del plan gratuito.
    if (typeof WebSocketRequestResponsePair !== 'undefined') {
      state.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
    }
  }

  /** Una conexión nueva o, si no es un WebSocket, el censo que pregunta cuánta gente hay (el Worker no deja pasar otra cosa). */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return Response.json({ players: this.players() });
    const pair = new WebSocketPair();
    this.accept(pair[1], new URL(request.url).searchParams.get('v'));
    return upgrade(pair[0]);
  }

  /** Acepta un socket con hibernación y comprueba la versión y el sitio. */
  accept(ws: HibernatableSocket, version: string | null): void {
    this.state.acceptWebSocket(ws);
    this.logic.open(this.conn(ws), version);
  }

  webSocketMessage(ws: HibernatableSocket, message: string | ArrayBuffer): void {
    const conn = this.conn(ws);
    const before = conn.peer !== null;
    this.logic.message(conn, message);
    if (!before && conn.peer !== null) this.tellPlayers();
  }

  /** Cloudflare pasa también el código, el motivo y si fue limpio: da igual por qué se fue. */
  webSocketClose(ws: HibernatableSocket): void {
    this.gone(ws);
  }

  webSocketError(ws: HibernatableSocket): void {
    this.gone(ws);
  }

  private gone(ws: HibernatableSocket): void {
    const conn = this.conn(ws);
    const before = conn.peer !== null;
    this.logic.close(conn);
    try {
      // Si Cloudflare aún lo lista, no cuenta para el límite ni puede volver a presentarse con un mensaje tardío.
      conn.refused = true;
      ws.close(1000, 'adiós');
    } catch {
      // ya estaba cerrado
    }
    if (before) this.tellPlayers();
  }

  private players(): number {
    return this.state.getWebSockets().filter((ws) => this.conn(ws).peer !== null).length;
  }

  /** Para las estadísticas (stats.ts): la sala no espera a que llegue ni le importa si falla. */
  private tellPlayers(): void {
    if (!this.env.POSTHOG_KEY || !this.state.id) return;
    const room = this.state.id.toString();
    const tell = async () => tellCensus((this.census ??= census(this.env)), room, this.players());
    const told = tell().catch(() => void (this.census = null));
    this.state.waitUntil?.(told);
  }

  /**
   * La conexión de un socket, siempre la misma. El jugador, o la marca de rechazada, se lee y se guarda en su attachment,
   * que sobrevive a la hibernación (como mucho 2 KiB: si no cabe, serializeAttachment lanza y la sala lo ignora).
   */
  private conn(ws: HibernatableSocket): Conn {
    let c = this.conns.get(ws);
    if (!c) {
      c = {
        send: (text) => ws.send(text),
        close: (code, reason) => ws.close(code, reason),
        get peer(): PeerState | null {
          return parseRoomPeer(ws.deserializeAttachment());
        },
        set peer(p: PeerState | null) {
          ws.serializeAttachment(p);
        },
        get refused(): boolean {
          const a = ws.deserializeAttachment() as { refused?: unknown } | null;
          return a?.refused === true;
        },
        set refused(r: boolean) {
          ws.serializeAttachment(r ? { refused: true } : null);
        },
      };
      this.conns.set(ws, c);
    }
    return c;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const r = route(new URL(request.url));
    if ('health' in r) return new Response('ss-link: servidor de salas\n');
    if ('notFound' in r) return new Response('No existe\n', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se espera una conexión WebSocket\n', { status: 426 });
    if ('refuse' in r) {
      // Se acepta para poder decir el motivo: el navegador no ve el código HTTP de un WebSocket rechazado.
      const pair = new WebSocketPair();
      pair[1].accept();
      refuse(pair[1], r.refuse);
      return upgrade(pair[0]);
    }
    return env.ROOMS.get(env.ROOMS.idFromName(r.room)).fetch(request);
  },

  /** Cada 5 minutos (`crons`, en wrangler.toml). */
  scheduled: (event: { scheduledTime: number }, env: StatsEnv): Promise<void> => sendStats(env, (url, init) => fetch(url, init), event.scheduledTime),
};
