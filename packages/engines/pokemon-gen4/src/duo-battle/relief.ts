// Un entrenador solo contra la pareja (#317): sus Pokémon se reparten entre los dos lados (`Duel.split`), y el juego solo
// busca relevo en el equipo de cada lado. Cuando uno se queda sin nadie, se le pasa uno de los que esperan en el otro. Los
// dos juegos ven las mismas órdenes en el mismo orden y llegan a la misma cuenta: no hace falta mandar nada.
import { ORDER, orderOf } from './gains';
import { PARTY } from './program';
import { type GamePacket, PACKET } from './wire';

/** Los puestos del campo de los rivales. */
export type Side = 1 | 3;
/**
 * Un Pokémon que cambia de lado. `swap`: su sitio lo ocupa el debilitado que había en el nuevo. `add`: se pone al final, y
 * en su sitio queda una copia del debilitado, o nada si era el último de su lado.
 */
export interface Move {
  from: Side;
  slot: number;
  to: Side;
  at: number;
  how: 'swap' | 'add';
}

export class Relief {
  private readonly active = new Map<number, number>();
  /** De cada lado, qué huecos siguen en pie. */
  private readonly able: Record<Side, boolean[]> = { 1: [], 3: [] };

  /** Lo que hay que mover tras este paquete, o null. */
  see(packet: GamePacket): Move | null {
    const { from: sender, type, data } = packet;
    // Los equipos de los rivales, que manda el retado al empezar.
    if (sender === 0 && (type === PACKET.foesParty || type === PACKET.othersParty)) {
      const count = new DataView(data.buffer, data.byteOffset).getUint32(PARTY.count, true);
      this.able[type === PACKET.foesParty ? 1 : 3] = Array<boolean>(count).fill(true);
      return null;
    }
    const order = orderOf(packet);
    if (!order || (order.battler !== 1 && order.battler !== 3)) return null;
    const to: Side = order.battler;
    if (order.slot !== undefined) this.active.set(to, order.slot);
    if (order.order !== ORDER.faint) return null;
    const from: Side = to === 1 ? 3 : 1;
    const [empty, other] = [this.able[to], this.able[from]];
    const fallen = this.active.get(to);
    if (fallen === undefined) return null;
    empty[fallen] = false;
    if (empty.includes(true)) return null;
    const fighting = this.active.get(from) ?? -1;
    const waiting = other.flatMap((able, i) => (able && i !== fighting ? [i] : []));
    // El otro lado también espera relevo: el primero que le quede es para él.
    if (waiting.length < (other[fighting] ? 1 : 2)) return null;
    const [slot] = waiting;
    // Nunca en el sitio del que acaba de caer: el juego no saca al mismo hueco que estaba en el campo.
    const spare = empty.findIndex((_, i) => i !== fallen);
    if (spare >= 0) {
      [empty[spare], other[slot]] = [true, false];
      return { from, slot, to, at: spare, how: 'swap' };
    }
    empty.push(true);
    if (slot === other.length - 1) other.pop();
    else other[slot] = false;
    return { from, slot, to, at: empty.length - 1, how: 'add' };
  }
}
