// Los Pokémon de Surf que hay en el mapa. Son efectos aparte de su personaje, y se leen de la memoria en vez de recordarlos: un
// estado los trae puestos, y la bolsa y los combates los quitan.
//
// - El efecto no se va con su personaje. Sigue escribiendo en su hueco, que puede ser ya de otro: hay que quitarlo antes.
// - El juego tiene un solo modelo para todos, porque nunca enseña más de uno: primero los coloca y luego los dibuja, así que
//   con dos salen los dos donde el último, también el del propio jugador. Nuestra función coloca y dibuja cada uno. No se
//   cambia el código del juego: se apunta a ella desde cada efecto.
import type { Memory } from '@ss-link/core';
import type { GameCode } from './game-code';
import type { Room } from './room';

/** `list`: cuántos efectos caben y dónde están. En cada uno, si existe, su personaje (si es un Pokémon de Surf) y quién lo dibuja. */
const EFFECTS = { list: 0x20, count: 0x00, first: 0x08, max: 256 };
const EFFECT = { size: 0xd4, exists: 0x00, rider: 0x38, draw: 0xc8 };

export interface Mount {
  at: number;
  /** Dónde está el personaje que lleva encima. */
  rider: number;
}

/** Dónde se apunta su personaje, para comprobar que sigue siendo él. */
export const riderAddress = ({ at }: Mount) => at + EFFECT.rider;

export function readMounts(memory: Memory, region: string, effects: number, code: GameCode, room: Room): Mount[] {
  const u32 = (address: number) => memory.read(region, { address, length: 4 })?.u32(address) ?? 0;
  const list = u32(effects + EFFECTS.list);
  const [count, first] = list ? [u32(list + EFFECTS.count), u32(list + EFFECTS.first)] : [0, 0];
  const all = count > 0 && count <= EFFECTS.max ? memory.read(region, { address: first, length: count * EFFECT.size }) : null;
  if (!all) return [];
  const found: Mount[] = [];
  const draws = (at: number) => all.u32(at + EFFECT.draw)!;
  for (let i = 0; i < count; i++) {
    const at = first + i * EFFECT.size;
    if (!all.u32(at + EFFECT.exists)) continue;
    const plain = draws(at) === (code.drawMount | 1);
    if (!plain && draws(at) !== room.drawAt()) continue;
    found.push({ at, rider: all.u32(at + EFFECT.rider)! });
    const ours = plain ? room.draw(code) : null;
    if (ours !== null) memory.write(region, at + EFFECT.draw, new Uint8Array(Uint32Array.of(ours).buffer));
  }
  return found;
}
