// Quien contesta por el compañero que se ha ido (ADR 0038), para que el juego del retado no se quede esperando. A cada
// orden del combate se responde como lo haría el otro, y por sus Pokémon se elige luchar con el primer movimiento.
import { type GamePacket, PACKET } from './wire';

/** El cuerpo de un paquete de combate: hacia quién va, de qué Pokémon del campo es (0 a 3), y la orden o la respuesta. */
const TO = { server: 0, client: 1, received: 2 } as const;
const BODY = { to: 0, battler: 1, order: 4 } as const;

const PARTNER = 1;
/** El Pokémon del campo del compañero, y el primer rival, que al elegir a quién atacar se dice con uno de más. */
const PARTNER_BATTLER = 2;
const FIRST_FOE = 1 + 1;

/** Las órdenes que esperan una respuesta de quien maneja ese Pokémon, y cuál se da. */
const ANSWERS: ReadonlyMap<number, (replacement: () => number) => number> = new Map([
  [14, () => 1], // ¿qué hace? Luchar
  [15, () => 1], // ¿con qué movimiento? El primero
  [16, () => FIRST_FOE], // ¿contra quién?
  [18, (replacement: () => number) => replacement() + 1], // ¿a quién saca ahora?
  [37, () => 1],
]);

const packet = (type: number, data: ArrayLike<number>): GamePacket => ({ from: PARTNER, type, data: Uint8Array.from(data) });
const isFoes = (type: number) => type >= PACKET.firstFoes && type < PACKET.lastOwn;

/** Sigue los paquetes en el orden en que los reciben los dos juegos, y sabe qué le falta por contestar al compañero. */
export class StandIn {
  private orders: { battler: number; order: number; answered: boolean }[] = [];
  /** Lo que el retado ha dicho de sí mismo al empezar y el compañero no: cuántos de cada tipo, y el último. */
  private readonly presented = new Map<number, { missing: number; data: Uint8Array }>();
  /** Los puntos a los que ha llegado cada uno y aún no han llegado todos. */
  private arrived: { from: number; at: number }[] = [];

  see({ from, type, data }: GamePacket): void {
    if (type === PACKET.arrived) this.arrived.push({ from, at: data[0] });
    else if (type === PACKET.all) this.arrived = this.arrived.filter((a) => a.at !== data[0]);
    else if (type >= PACKET.firstOwn && type <= PACKET.lastOwn && !isFoes(type)) {
      const before = this.presented.get(type);
      const missing = (before?.missing ?? 0) + (from === PARTNER ? -1 : 1);
      this.presented.set(type, { missing, data: from === PARTNER ? (before?.data ?? data) : data });
    } else if (type === PACKET.action) this.seeAction(from, data);
  }

  private seeAction(from: number, data: Uint8Array): void {
    const [battler, order] = [data[BODY.battler], data[BODY.order]];
    if (data[BODY.to] === TO.client) this.orders.push({ battler, order, answered: false });
    else if (from !== PARTNER) return;
    else if (data[BODY.to] === TO.received) {
      const i = this.orders.findIndex((o) => o.battler === battler && o.order === order);
      if (i >= 0) this.orders.splice(i, 1);
    } else {
      const asked = this.orders.find((o) => o.battler === battler && !o.answered && ANSWERS.has(o.order));
      if (asked) asked.answered = true;
    }
  }

  /** Lo que el compañero contestaría ahora, una sola vez. `replacement`: el hueco del Pokémon que sacaría. */
  answers(replacement: () => number): GamePacket[] {
    const out: GamePacket[] = [];
    // Si se ha ido antes de presentarse, va una copia del retado.
    for (const [type, { missing, data }] of this.presented) {
      for (let i = 0; i < missing; i++) out.push(packet(type, data));
      this.presented.set(type, { missing: Math.min(missing, 0), data });
    }
    const arrived = this.arrived.splice(0);
    const reached = new Set(arrived.filter((a) => a.from === PARTNER).map((a) => a.at));
    for (const at of new Set(arrived.map((a) => a.at))) if (!reached.has(at)) out.push(packet(PACKET.arrived, [at]));
    for (const { battler, order, answered } of this.orders.splice(0)) {
      const answer = battler === PARTNER_BATTLER && !answered ? ANSWERS.get(order)?.(replacement) : undefined;
      if (answer !== undefined) out.push(packet(PACKET.action, [TO.server, battler, 4, 0, answer, 0, 0, 0]));
      out.push(packet(PACKET.action, [TO.received, battler, 4, 0, order, PARTNER, 0, 0]));
    }
    return out;
  }
}
