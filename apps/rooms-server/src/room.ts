// Lógica de una sala (ADR 0014), sin Cloudflare ni Node: la usan el Durable Object (worker.ts) y el servidor local
// (node-server.ts). Es un retransmisor: conoce el sobre del protocolo, nunca lo que dicen las funcionalidades.
import {
  byteLength,
  MAX_PEERS,
  MESSAGES_PER_SECOND,
  parseClientMsg,
  versionVerdict,
  type RefuseReason,
  type ServerMsg,
} from '@ss-link/adapter-network-websocket';
import { cleanName, parseRoomPeer, ROOM_LIMITS, type RoomPeer } from '@ss-link/core';

/** Lo que el servidor sabe de un jugador presentado. En Cloudflare vive en el attachment de su socket. */
export type PeerState = RoomPeer;

/**
 * Una conexión con la sala. `peer` es null hasta que el jugador se presenta. `refused` marca una conexión rechazada:
 * lo que llegue de ella después (mientras se cierra) se ignora. En Cloudflare, los dos viven en el attachment.
 */
export interface Conn {
  send(text: string): void;
  close(code: number, reason: string): void;
  peer: PeerState | null;
  refused: boolean;
}

export interface RoomOptions {
  newId?: () => string;
  now?: () => number;
}

/** Código de cierre de una conexión rechazada; el motivo va también en el mensaje `refused`. */
export const REFUSED_CLOSE_CODE = 4000;

/** Avisa del rechazo y cierra. Sirve también antes de que exista la sala (código no válido). */
export function refuse(conn: Pick<Conn, 'send' | 'close'>, reason: RefuseReason): void {
  try {
    conn.send(JSON.stringify({ t: 'refused', reason } satisfies ServerMsg));
  } finally {
    conn.close(REFUSED_CLOSE_CODE, reason);
  }
}

/** ¿El texto es un `join` con un nombre que no vale? Para decir `bad-name` en vez de `bad-message`. */
function isBadNameJoin(text: string): boolean {
  try {
    const x = JSON.parse(text) as { t?: unknown; name?: unknown };
    return typeof x === 'object' && x !== null && x.t === 'join' && cleanName(x.name) === null;
  } catch {
    return false;
  }
}

export class RoomLogic {
  private readonly rate = new WeakMap<Conn, { second: number; count: number }>();
  private readonly newId: () => string;
  private readonly now: () => number;

  /** `conns` devuelve todas las conexiones abiertas de la sala, también la que acaba de llegar. */
  constructor(
    private readonly conns: () => Conn[],
    opts: RoomOptions = {},
  ) {
    this.newId = opts.newId ?? (() => crypto.randomUUID().slice(0, 8));
    this.now = opts.now ?? (() => Date.now());
  }

  /** Una conexión nueva: comprueba la versión del protocolo y que quepa. */
  open(conn: Conn, version: string | null): void {
    const verdict = versionVerdict(version);
    if (verdict) return this.reject(conn, verdict);
    // Las rechazadas que aún se están cerrando no ocupan sitio.
    if (this.conns().filter((c) => !c.refused).length > MAX_PEERS) return this.reject(conn, 'room-full');
  }

  message(conn: Conn, data: string | ArrayBuffer): void {
    if (conn.refused) return; // rechazada: se está cerrando y no puede entrar
    const text = typeof data === 'string' && byteLength(data) <= ROOM_LIMITS.messageBytes ? data : null;
    if (!conn.peer) {
      // Antes de presentarse solo vale un `join` correcto.
      const msg = text === null ? null : parseClientMsg(text);
      if (msg?.t === 'join') return this.join(conn, msg.name, msg.appVersion);
      return this.reject(conn, text !== null && isBadNameJoin(text) ? 'bad-name' : 'bad-message');
    }
    const msg = text === null ? null : parseClientMsg(text);
    if (!msg) return;
    if (msg.t === 'ping') return this.deliver(conn, { t: 'pong' }); // fuera del límite: no se pierde la conexión por ir con prisa
    if (!this.allow(conn)) return;
    const me = conn.peer;
    switch (msg.t) {
      case 'game': {
        const peer = { ...me, game: msg.hello };
        try {
          conn.peer = peer;
        } catch {
          return; // no cabe donde se guarda el jugador (attachment de Cloudflare): se ignora el anuncio
        }
        return this.broadcast(conn, { t: 'peer-updated', peer });
      }
      case 'send': {
        const out: ServerMsg = { t: 'msg', from: me.id, ch: msg.ch, msg: msg.msg };
        for (const c of this.others(conn)) if (msg.to === '*' || c.peer!.id === msg.to) this.deliver(c, out);
        return;
      }
      case 'join':
        return; // ya se presentó
    }
  }

  /** Rechaza la conexión y la marca, para ignorar lo que llegue de ella mientras se cierra. */
  private reject(conn: Conn, reason: RefuseReason): void {
    conn.refused = true;
    refuse(conn, reason);
  }

  /** La conexión se ha cerrado: si se había presentado, los demás reciben la baja. */
  close(conn: Conn): void {
    if (conn.peer) this.broadcast(conn, { t: 'peer-left', id: conn.peer.id });
  }

  private join(conn: Conn, name: string, appVersion: string): void {
    const taken = new Set(this.others(conn).map((c) => c.peer!.id));
    let id = this.newId();
    while (taken.has(id)) id = this.newId();
    const peer: PeerState = { id, name, appVersion, game: null };
    try {
      conn.peer = peer;
    } catch {
      // no se ha podido guardar: se comprueba abajo
    }
    // Si no se puede leer de vuelta (no cabe) o los clientes no lo aceptarían, no queda a medias: se rechaza.
    if (conn.peer?.id !== id || parseRoomPeer(peer) === null) return this.reject(conn, 'bad-message');
    this.deliver(conn, { t: 'welcome', you: id, peers: this.others(conn).map((c) => c.peer!) });
    this.broadcast(conn, { t: 'peer-joined', peer });
  }

  /** Las demás conexiones presentadas. */
  private others(conn: Conn): Conn[] {
    return this.conns().filter((c) => c !== conn && !c.refused && c.peer !== null);
  }

  private broadcast(from: Conn, m: ServerMsg): void {
    for (const c of this.others(from)) this.deliver(c, m);
  }

  /** Envía sin dejar que una conexión rota impida que les llegue a los demás. */
  private deliver(c: Conn, m: ServerMsg): void {
    try {
      c.send(JSON.stringify(m));
    } catch {
      // La conexión se está cerrando: su baja llegará con close().
    }
  }

  /** Como mucho MESSAGES_PER_SECOND mensajes por segundo y conexión. */
  private allow(conn: Conn): boolean {
    const second = Math.floor(this.now() / 1000);
    const r = this.rate.get(conn);
    if (!r || r.second !== second) {
      this.rate.set(conn, { second, count: 1 });
      return true;
    }
    r.count++;
    return r.count <= MESSAGES_PER_SECOND;
  }
}
