// Cliente del servidor de salas (ADR 0014). Solo usa el WebSocket estándar: corre igual en la ventana de Electron
// y en un navegador. Lleva la conexión, la lista de jugadores, el juego anunciado y la reconexión.
import { cleanName, ROOM_LIMITS, type Disposable, type Locale, type PeerHello, type RoomPeer } from '@ss-link/core';
import { byteLength, isRoomCode, normalizeRoomCode, parseServerMsg, roomUrl, type ClientMsg } from './protocol';
import { texts } from './texts';

/** Lo que usamos de un WebSocket. */
export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export type RoomState =
  | { s: 'out' }
  | { s: 'connecting'; code: string }
  | { s: 'in'; code: string; you: string }
  | { s: 'reconnecting'; code: string; retryInMs: number }
  | { s: 'refused'; code: string; reason: string };

export interface RoomClientOptions {
  /** Dirección del servidor de salas, p. ej. `wss://…` o `ws://localhost:8787`. */
  serverUrl: string;
  appVersion: string;
  /** El idioma de los motivos de `join` (ADR 0075). */
  locale: Locale;
  /** Abre la conexión; por defecto, el WebSocket estándar. */
  connect?: (url: string) => SocketLike;
}

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
const PING_EVERY_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;
/** Si el servidor acepta la conexión pero no da la bienvenida en este tiempo, se da por perdida. */
const WELCOME_TIMEOUT_MS = 15_000;

/** Avisa a cada oyente; uno que falla no impide que lleguen los demás. */
function notify<A extends unknown[]>(listeners: Set<(...args: A) => void>, ...args: A): void {
  for (const cb of listeners) {
    try {
      cb(...args);
    } catch (err) {
      console.error('Error en un oyente de la sala:', err);
    }
  }
}

function on<A extends unknown[]>(listeners: Set<(...args: A) => void>, cb: (...args: A) => void): Disposable {
  listeners.add(cb);
  return { dispose: () => listeners.delete(cb) };
}

/** La sala en la que está el jugador, vista desde su app. */
export class RoomClient {
  state: RoomState = { s: 'out' };
  peers: RoomPeer[] = [];
  private readonly stateListeners = new Set<(s: RoomState) => void>();
  private readonly peerListeners = new Set<(p: RoomPeer[]) => void>();
  private readonly messageListeners = new Set<(from: string, ch: string, msg: unknown) => void>();
  private readonly connect: (url: string) => SocketLike;
  private socket: SocketLike | null = null;
  private target: { code: string; name: string } | null = null;
  private game: PeerHello | null = null;
  private retryMs = FIRST_RETRY_MS;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private welcomeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: RoomClientOptions) {
    this.connect = opts.connect ?? ((url) => new WebSocket(url) as unknown as SocketLike);
  }

  onState(cb: (s: RoomState) => void): Disposable {
    return on(this.stateListeners, cb);
  }

  onPeers(cb: (p: RoomPeer[]) => void): Disposable {
    return on(this.peerListeners, cb);
  }

  onMessage(cb: (from: string, ch: string, msg: unknown) => void): Disposable {
    return on(this.messageListeners, cb);
  }

  /** Entra en la sala (saliendo de la anterior). Lanza un error con el motivo si el código o el nombre no valen. */
  join(code: string, name: string): void {
    const c = normalizeRoomCode(code);
    if (!isRoomCode(c)) throw new Error(texts[this.opts.locale].badCode);
    const n = cleanName(name);
    if (n === null) throw new Error(texts[this.opts.locale].badName(ROOM_LIMITS.nameChars));
    this.stop();
    this.target = { code: c, name: n };
    this.retryMs = FIRST_RETRY_MS;
    this.open();
  }

  leave(): void {
    this.stop();
    this.target = null;
    this.setState({ s: 'out' });
  }

  /** El juego que se anuncia a la sala (null: ninguno). Se reenvía al volver a entrar. */
  setGame(hello: PeerHello | null): void {
    this.game = hello;
    if (this.state.s === 'in') this.write({ t: 'game', hello });
  }

  /** Envía por el canal de una funcionalidad. false si no está en la sala o el mensaje es demasiado grande. */
  send(to: string, ch: string, msg: unknown): boolean {
    if (this.state.s !== 'in') return false;
    return this.write({ t: 'send', to, ch, msg });
  }

  private write(m: ClientMsg): boolean {
    let text: string;
    try {
      text = JSON.stringify(m);
    } catch {
      return false; // no se puede pasar a JSON (BigInt, ciclos): se descarta sin error
    }
    if (!this.socket || byteLength(text) > ROOM_LIMITS.messageBytes) return false;
    this.socket.send(text);
    return true;
  }

  private open(): void {
    const target = this.target!;
    const socket = this.connect(roomUrl(this.opts.serverUrl, target.code));
    this.socket = socket;
    this.setState({ s: 'connecting', code: target.code });
    socket.onopen = () => this.write({ t: 'join', name: target.name, appVersion: this.opts.appVersion });
    socket.onmessage = (ev) => this.receive(ev.data);
    socket.onclose = () => this.lost();
    socket.onerror = () => {}; // siempre llega después un close
    this.welcomeTimer = setTimeout(() => this.drop(), WELCOME_TIMEOUT_MS);
  }

  private receive(data: unknown): void {
    const m = typeof data === 'string' ? parseServerMsg(data) : null;
    if (!m || !this.target) return;
    switch (m.t) {
      case 'welcome':
        if (this.welcomeTimer) clearTimeout(this.welcomeTimer);
        this.welcomeTimer = null;
        this.retryMs = FIRST_RETRY_MS;
        if (this.game) this.write({ t: 'game', hello: this.game }); // antes de avisar a nadie: lo que manden sin él, los demás lo descartan
        this.setState({ s: 'in', code: this.target.code, you: m.you });
        this.setPeers(m.peers);
        this.startPing();
        return;
      case 'refused': {
        const code = this.target.code;
        this.stop();
        this.setState({ s: 'refused', code, reason: m.reason });
        return;
      }
      case 'peer-joined':
        return this.setPeers([...this.peers.filter((p) => p.id !== m.peer.id), m.peer]);
      case 'peer-updated':
        return this.setPeers(this.peers.map((p) => (p.id === m.peer.id ? m.peer : p)));
      case 'peer-left':
        return this.setPeers(this.peers.filter((p) => p.id !== m.id));
      case 'msg':
        return notify(this.messageListeners, m.from, m.ch, m.msg);
      case 'pong':
        if (this.pongTimer) clearTimeout(this.pongTimer);
        this.pongTimer = null;
        return;
    }
  }

  private startPing(): void {
    this.pingTimer = setInterval(() => {
      this.write({ t: 'ping' });
      this.pongTimer ??= setTimeout(() => this.drop(), PONG_TIMEOUT_MS);
    }, PING_EVERY_MS);
  }

  /** La conexión no responde: se cierra y se trata como perdida. */
  private drop(): void {
    const socket = this.socket;
    this.lost();
    socket?.close();
  }

  /** La conexión se ha perdido sin que lo pidiéramos: vuelve a intentarlo, cada vez esperando más. */
  private lost(): void {
    if (!this.target) return;
    this.detach();
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
    this.setState({ s: 'reconnecting', code: this.target.code, retryInMs: wait });
    this.setPeers([]);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, wait);
  }

  /** Cierra la conexión actual y cancela los temporizadores, sin cambiar de estado. */
  private stop(): void {
    const socket = this.socket;
    this.detach();
    socket?.close();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.peers.length) this.setPeers([]);
  }

  /** Suelta el socket actual: lo que haga a partir de ahora ya no cuenta. */
  private detach(): void {
    if (this.socket) {
      this.socket.onopen = this.socket.onmessage = this.socket.onclose = this.socket.onerror = null;
    }
    this.socket = null;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    if (this.welcomeTimer) clearTimeout(this.welcomeTimer);
    this.pingTimer = this.pongTimer = this.welcomeTimer = null;
  }

  private setState(s: RoomState): void {
    this.state = s;
    notify(this.stateListeners, s);
  }

  private setPeers(p: RoomPeer[]): void {
    this.peers = p;
    notify(this.peerListeners, p);
  }
}
