// Lleva los paquetes de un combate de un jugador a otro (ADR 0057): en orden, agrupados para no pasar del límite de la
// sala, y guardando los que el otro no ha confirmado, por si se corta la conexión y hay que repetirlos.
import type { DuoPacket } from '@ss-link/family-pokemon';
import { type DataMsg, MAX_DATA_CHARS, MAX_PACKET_BYTES, MAX_PACKETS, type WirePacket } from './wire';

export type { DataMsg } from './wire';

/** 12 mensajes por segundo como mucho: el servidor corta a 40 entre todos los canales (ADR 0014). */
export const SEND_EVERY_MS = 85;
/** Sin nada que mandar, cada cuánto se confirma lo recibido. */
const ACK_EVERY_MS = 500;
/** Sin confirmación en este tiempo, se repite. */
const RESEND_MS = 3000;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export class Pipe {
  /** Lo mandado que el otro no ha confirmado, y detrás lo que aún no ha salido. El primero es el paquete `first`. */
  private pending: WirePacket[] = [];
  private first = 0;
  /** Cuántos de `pending` han salido ya. */
  private out = 0;
  private received = 0;
  private confirmed = 0;
  private lastSent = -Infinity;
  private lastProgress = 0;

  constructor(
    private readonly send: (msg: DataMsg) => void,
    private readonly now: () => number,
  ) {
    this.lastProgress = now();
  }

  /** False, sin apuntar nada, si alguno no cabe en la sala: sin él el combate no puede seguir. */
  push(packets: readonly DuoPacket[]): boolean {
    if (packets.some((p) => p.data.length > MAX_PACKET_BYTES)) return false;
    for (const { from, type, data } of packets) this.pending.push([from, type, toBase64(data)]);
    return true;
  }

  /** Manda lo que toque, sin pasar del ritmo. Se llama en cada fotograma. */
  flush(): void {
    const now = this.now();
    if (this.out > 0 && now - this.lastProgress >= RESEND_MS) this.resend();
    if (now - this.lastSent < SEND_EVERY_MS) return;
    if (this.out === this.pending.length) {
      if (this.received > this.confirmed && now - this.lastSent >= ACK_EVERY_MS) this.emit(this.first + this.out, []);
      return;
    }
    const p: WirePacket[] = [];
    for (let chars = 0, i = this.out; i < this.pending.length && p.length < MAX_PACKETS; i++) {
      chars += this.pending[i][2].length + 16;
      if (p.length > 0 && chars > MAX_DATA_CHARS) break;
      p.push(this.pending[i]);
    }
    if (this.out === 0) this.lastProgress = now;
    this.emit(this.first + this.out, p);
    this.out += p.length;
  }

  /** Ya se han confirmado en ambos sentidos incluso los paquetes del último fotograma. */
  drained(): boolean {
    return this.pending.length === 0 && this.received === this.confirmed;
  }

  /** Lo que el otro no ha confirmado vuelve a salir, al ritmo de siempre y agrupado: al volver tras un corte. */
  resend(): void {
    this.lastProgress = this.now();
    this.out = 0;
  }

  /** Lo que trae un mensaje del otro. Lo que ya había llegado se ignora, y lo que se adelanta también: volverá a llegar. */
  receive({ n, ack, p }: DataMsg): DuoPacket[] {
    const done = Math.min(ack, this.first + this.out) - this.first;
    if (done > 0) {
      this.pending.splice(0, done);
      this.first += done;
      this.out -= done;
      this.lastProgress = this.now();
    }
    if (n > this.received) return [];
    if (n + p.length <= this.received) {
      // Si repite datos, pudo perderse la última confirmación. Nunca confirmar una confirmación.
      if (p.length) this.confirmed = 0;
      return [];
    }
    const fresh = p.slice(this.received - n);
    this.received += fresh.length;
    return fresh.map(([from, type, data]) => ({ from, type, data: fromBase64(data) }));
  }

  private emit(n: number, p: WirePacket[]): void {
    this.lastSent = this.now();
    this.confirmed = this.received;
    this.send({ n, ack: this.received, p });
  }
}
