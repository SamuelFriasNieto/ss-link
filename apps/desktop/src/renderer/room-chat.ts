// El chat de la sala (ADR 0019): es de la app, como la sala, así que existe sin juego y sobrevive a los cambios de ROM.
// Viaja por el canal reservado `app.chat`, que nunca llega al motor. El autor lo pone el servidor (`from`), nunca el
// mensaje, y la hora es la local al recibirlo. El texto se muestra siempre como texto, nunca como HTML.
import type { RoomClient, RoomState } from '@ss-link/adapter-network-websocket';
import type { Disposable, RoomPeer } from '@ss-link/core';
import { texts } from '../texts';

export const CHAT_CHANNEL = 'app.chat';
/** Caracteres (puntos de código) de un mensaje. */
export const CHAT_MAX_CHARS = 500;
/** Líneas que se guardan; las más antiguas se olvidan. */
export const CHAT_MAX_LINES = 200;
/**
 * Ritmo de envío: como mucho `CHAT_BURST` mensajes en cada `CHAT_BURST_MS`. El servidor descarta en silencio lo que
 * pase de 40 mensajes por segundo y conexión, compartidos con las funcionalidades del juego (ADR 0014): el chat se
 * queda muy por debajo para que nunca se pierda un mensaje que se ve como enviado.
 */
export const CHAT_BURST = 5;
export const CHAT_BURST_MS = 3000;

/** `ok`: apuntado (y enviado, o marcado como no enviado). `empty`: el texto no vale. `off`: no se puede enviar ahora. `too-fast`: hay que esperar. */
export type SendResult = 'ok' | 'empty' | 'off' | 'too-fast';

export type ChatRoom = Pick<RoomClient, 'state' | 'peers' | 'onState' | 'onPeers' | 'onMessage' | 'send'>;

export type ChatLine =
  /** Los propios no llevan nombre: la ventana pone «Tú» en su idioma. */
  | { id: number; kind: 'msg'; at: Date; text: string; mine: true; failed: boolean }
  | { id: number; kind: 'msg'; at: Date; name: string; text: string; mine: false; failed: boolean }
  | { id: number; kind: 'joined' | 'left'; at: Date; name: string };

/** `off`: fuera de una sala. `paused`: entrando o reconectando (se ven los mensajes, no se envía). `live`: dentro. */
export type ChatStatus = 'off' | 'paused' | 'live';

/** Controles, formato invisible (anchura cero, dirección del texto), sustitutos sueltos y separadores de línea y párrafo. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/gu;
/** La unión de anchura cero (ZWJ) dentro de un emoji compuesto (👨‍👩‍👧, 👩🏽‍💻, ❤️‍🔥). Es lo único oculto que se deja. */
const EMOJI_ZWJ = /(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})/gu;
const KEEP = '\uE000'; // marcador temporal: es de uso privado, no oculto

/** El texto de un mensaje sin caracteres ocultos ni espacios en los extremos, o null si está vacío o es largo. */
export function cleanChatText(x: unknown): string | null {
  if (typeof x !== 'string' || x.length > CHAT_MAX_CHARS * 8) return null; // lo enorme se descarta antes de recorrerlo
  const text = x
    .replace(/\uE000/g, '')
    .replace(EMOJI_ZWJ, KEEP)
    .replace(HIDDEN, '')
    .replace(/\uE000/g, '\u200D')
    .trim();
  const n = Array.from(text).length;
  return n >= 1 && n <= CHAT_MAX_CHARS ? text : null;
}

/** El borrador recortado a `CHAT_MAX_CHARS` puntos de código, sin partir nunca un carácter visible (un emoji compuesto entra entero o no entra). */
export function fitChatText(s: string): string {
  let out = '';
  let n = 0;
  for (const { segment } of graphemes.segment(s)) {
    const len = Array.from(segment).length;
    if (n + len > CHAT_MAX_CHARS) break;
    out += segment;
    n += len;
  }
  return out;
}
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Cómo se compara un nombre para saber si se repite: sin mayúsculas, tildes ni espacios en los extremos. */
const nameKey = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
/** Los propios mensajes salen como «Tú»: quien se llame así, en cualquiera de los idiomas, siempre lleva marca. */
const RESERVED = new Set(Object.values(texts).map((t) => nameKey(t.chat.you)));

/**
 * El nombre con que se muestra un jugador. Si se repite en la sala (o es «Tú»), lleva detrás un trozo de su id, que
 * asigna el servidor y todos ven igual: «Ana #3fa2».
 */
function displayName(id: string, peers: Map<string, string>): string {
  const name = peers.get(id)!;
  const key = nameKey(name);
  const repeated = RESERVED.has(key) || [...peers].some(([other, n]) => other !== id && nameKey(n) === key);
  return repeated ? `${name} #${id.slice(0, 4)}` : name;
}

/** Lo que llega por `app.chat`: `{ v: 1, text }`. Si algo no cuadra, null. */
export function parseChatMsg(x: unknown): { text: string } | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null;
  const m = x as Record<string, unknown>;
  if (m.v !== 1) return null;
  const text = cleanChatText(m.text);
  return text === null ? null : { text };
}

/** El chat de la sala en la que está el jugador: escucha la sala y guarda las líneas desde que entró. */
export class RoomChat implements Disposable {
  lines: ChatLine[] = [];
  status: ChatStatus = 'off';
  private code: string | null = null;
  /** Quién hay en la sala (id → nombre). null: aún no ha llegado la lista tras entrar, y la primera no se anuncia. */
  private known: Map<string, string> | null = null;
  private nextId = 1;
  /** Cuándo se enviaron los últimos mensajes propios (ms), para el ritmo de envío. */
  private sentAt: number[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly subs: Disposable[];

  constructor(
    private readonly room: ChatRoom,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.subs = [
      room.onState((s) => this.stateChanged(s)),
      room.onPeers((p) => this.peersChanged(p)),
      room.onMessage((from, ch, msg) => this.received(from, ch, msg)),
    ];
    this.stateChanged(room.state);
    if (this.status === 'live') this.peersChanged(room.peers);
  }

  onChange(cb: () => void): Disposable {
    this.listeners.add(cb);
    return { dispose: () => this.listeners.delete(cb) };
  }

  /** Envía un mensaje a todos. Si la sala no lo puede enviar, se apunta como no enviado. */
  send(raw: string): SendResult {
    if (this.status !== 'live') return 'off';
    const text = cleanChatText(raw);
    if (text === null) return 'empty';
    const now = this.now().getTime();
    // Lo que parece futuro es que el reloj se ha atrasado: no cuenta, para no bloquear el envío.
    this.sentAt = this.sentAt.filter((t) => t > now - CHAT_BURST_MS && t <= now);
    if (this.sentAt.length >= CHAT_BURST) return 'too-fast';
    this.sentAt.push(now);
    const ok = this.room.send('*', CHAT_CHANNEL, { v: 1, text });
    this.push({ kind: 'msg', text, mine: true, failed: !ok });
    return 'ok';
  }

  dispose(): void {
    this.subs.forEach((s) => s.dispose());
    this.listeners.clear();
  }

  private stateChanged(s: RoomState): void {
    if (s.s === 'out' || s.s === 'refused') {
      this.code = null;
      this.reset('off');
      return;
    }
    this.known = null; // la siguiente lista es la de la bienvenida: no se anuncia
    if (s.code !== this.code) {
      // Otra sala: no hay chat hasta estar dentro, y empieza vacío.
      this.lines = [];
      this.code = s.s === 'in' ? s.code : null;
      this.status = s.s === 'in' ? 'live' : 'off';
    } else {
      // La misma sala: al reconectar se siguen viendo los mensajes.
      this.status = s.s === 'in' ? 'live' : 'paused';
    }
    this.changed();
  }

  private peersChanged(peers: RoomPeer[]): void {
    if (this.status !== 'live') return;
    const now = new Map(peers.map((p) => [p.id, p.name]));
    const before = this.known;
    this.known = now;
    if (!before) return;
    const joined = [...now].filter(([id]) => !before.has(id));
    const left = [...before].filter(([id]) => !now.has(id));
    joined.forEach(([id]) => this.add({ kind: 'joined', name: displayName(id, now) }));
    left.forEach(([id]) => this.add({ kind: 'left', name: displayName(id, before) }));
    if (joined.length || left.length) this.changed();
  }

  private received(from: string, ch: string, msg: unknown): void {
    if (ch !== CHAT_CHANNEL || this.status !== 'live') return;
    const m = parseChatMsg(msg);
    if (!this.known?.has(from) || !m) return;
    this.push({ kind: 'msg', name: displayName(from, this.known), text: m.text, mine: false, failed: false });
  }

  private reset(status: ChatStatus): void {
    this.lines = [];
    this.known = null;
    this.status = status;
    this.changed();
  }

  private push(line: DistributiveOmit<ChatLine, 'id' | 'at'>): void {
    this.add(line);
    this.changed();
  }

  private add(line: DistributiveOmit<ChatLine, 'id' | 'at'>): void {
    this.lines = [...this.lines, { ...line, id: this.nextId++, at: this.now() } as ChatLine].slice(-CHAT_MAX_LINES);
  }

  private changed(): void {
    this.listeners.forEach((cb) => cb());
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
